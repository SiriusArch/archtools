# archtools — Mimari Tasarım Asistanı Platformu

Mimari yardımcı araçların toplandığı depo. On bir modül tek sitede, ortak proje verisiyle çalışır: bir modülde yaptığınız değişiklik diğerlerine otomatik yansır. İlk üçü bina içini, sonraki üçü bina çevresini ve parseli, sonraki ikisi tasarım üretimini ve maliyeti, sonraki üçü ölçekli vaziyet, kolaj ve pafta çizimini ele alır; sonuncusu bütün bu çıktıları tek paftada toplar.

> **Yayın durumu:** yalnızca **01 · İşlev Şeması** erişilebilir. Diğer modüller kaynak olarak depoda durur ancak yayın paketine girmez.

| # | Modül | Ne yapar | Rota |
|---|---|---|---|
| 01 | **İşlev Şeması** (Bubble Diagram) | Mekân + m² ekle, ilişkileri kur, daireleri yerleştir, verimlilik skoru ve Akıllı Öneri | `#/islev` |
| 02 | **Mekân Etüdü** | Mekân ağırlıklı serbest düzen: her mekân kendi şekliyle (**32 şekil**: dikdörtgen, L / T / U / Z / artı, yamuk, altıgen, sekizgen, daire, elips, yarım daire, kemer, **organik** bulut / yaprak / damla / çakıl / kıvrım …), boyutu, konumu ve dönüşüyle ölçekli birim; içine **donatı** (mobilya, sıhhi tesisat, bitki …) yerleştirilir; kat isteğe bağlıdır — mekâna kat verirseniz plan kat süzgeci, izometrik ve süreç görünümü açılır. Mekânlar arası ilişki canlı; tutamaçla boyutlandırma, kenar yapışması, adımlı **süreç** şeridi, ağaç / yaya oku gibi ek öğeler. **Çevre**: Yandex (2B / 3B), OpenStreetMap ya da HERE harita altlığında (öncelik bu sırayla) seçili konumda çalışma; parsel, bağlam ve **Vaziyet Planı'ndaki bir binanın içini** açıp düzenleme (çevre hep görünür). Kat bloğu kipi: mekânları katlara dağıt, kat skoru. PNG · PDF · DXF | `#/kat` |
| 03 | **Mekân Analizi** | Patlatılmış izometrik simülasyon: katlar (üst üste), mekânlar (yan yana, serbest düzendeki şekillerle) ve analiz katmanları kipleri, döndür / patlat / seç, uyum skoru | `#/analiz` |
| 04 | **Arsa Analizi** | Konum ara (OpenStreetMap ya da kendi anahtarınızla HERE; HERE 3B görünüm), yürüme erişimi bantları, ulaşım, yeşil alan, işlev karışımı, gürültü göstergesi, iklim ve güneş; izometrik katman paftası; konum skoru | `#/arsa` |
| 05 | **İmar ve Kapasite** | Parsel çiz, TAKS / KAKS / yençok / çekme gir; yapılabilir zarf, kütle, kat sayısı, daire sayısı, otopark, gölge; senaryo karşılaştırma | `#/imar` |
| 06 | **Yer Seçimi** | Aday konumları aynı ölçütlerle sırala (ağırlık ve filtre) ya da çevreyi tarayıp en uygun noktaları ısı haritasında bul | `#/yer` |
| 07 | **Tasarım Üretici** | İmar ve parselden kütle, tipik kat planı (daire karması slider'larıyla), bodrum otopark, alternatif karşılaştırma; DXF · IFC4 · Excel · GeoJSON · KML | `#/tasarim` |
| 08 | **Maliyet ve Fizibilite** | Seçili tasarımdan metraj, maliyet, gelir, nakit akışı, kâr, başabaş ve artık arsa değeri, duyarlılık; canlı formüllü Excel | `#/fizibilite` |
| 09 | **Vaziyet Planı** | 1/200 – 1/5000 ölçekli A3 vaziyet paftası: sürükleyerek / köşe tıklayarak yeni ve mevcut yapı, taşıt ve yaya yolu, yeşil alan, su, meydan, otopark, proje sınırı, ağaç ve yazı çiz; köşe tutamaçları, kaydır, tekerlekle ölçek, komşu köşeye yapışma; gölge, kat etiketi, ölçek çubuğu, kuzey oku, lejant; TAKS / KAKS / yeşil oranı; Yandex (2B / 3B) / OpenStreetMap / HERE harita altlığında seçili konuma çizim; örnek mahalle, Mekân Etüdü ve İmar parselinden içe alma; PNG · PDF · DXF | `#/vaziyet` |
| 10 | **Kolaj Oluşturucu** | Sunum kolajı: fotoğraf yükle ya da **20 hazır fotoğraf** kullan (cephe, kent, iç mekân, doğa, doku; siyah-beyaz, kontrast / parlaklık, **kırpma**, elips / kemer maskesi), tek vurgu renkli kütleler (dörtgen, elips, üçgen, kemer, serbest çokgen; çarpma karışımı), beyaz siluetler (insan, ağaç, kuş, siluet), elle çizilmiş çizgi / ok, etiketler; sürükle, boyutlandır, döndür, katman sırası, kilitle / gizle; sürükle-bırak ve yapıştırma; A3 / kare / 16:9; PNG · PDF; görselleri de içeren JSON | `#/kolaj` |
| 11 | **Pafta Şablonu** | A3 – A0 jüri paftası düzenleyici: 7 hazır şablon (jüri paftası, dikey afiş, ızgara, kolaj + vaziyet, süreç şeridi, tek görsel, boş); diğer araçların çıktıları (vaziyet, kolaj, işlev şeması, mekân etüdü plan / izometrik / süreç, mekân analizi, arsa, imar, tasarım, fizibilite) **canlı bağlı** panel olarak yerleşir; yüklenen görseller, metin, künye, lejant, otomatik veri satırları (parsel, TAKS, KAKS, kat, daire, maliyet), renk bloğu, çizgi, kuzey oku; panel görsellerinde **kırpma**; tek tuşla **Monokrom** (bütün çalışmalar seçilen tek renge çevrilir); sürükle, boyutlandır, kenar / orta / kenar boşluğuna yaslanma kılavuzları, hizala, katman sırası, kilitle / gizle, geri al; PNG · PDF · JSON | `#/pafta` |

**Çoklu seçim ve toplu taşıma** (İşlev Şeması, Mekân Etüdü, Vaziyet Planı, Kolaj, Pafta Şablonu): boş alanda sürükleyerek kutu çizin — soldan sağa çizilen kutu yalnızca tamamen içine aldıklarınızı, sağdan sola çizilen değdiklerinizi seçer; **Shift + tık** seçime ekler / çıkarır, **Shift + sürükle** bir öğenin üstünden de kutu başlatır, **Ctrl+A** hepsini seçer. Seçili öğelerden birini sürükleyince hepsi birlikte taşınır (yapışma ve ızgara korunur, tek geri alma adımı); ok tuşları hepsini kaydırır, **Esc** seçimi bırakır, **Delete** (mekân dışında) toplu siler. Mekân Etüdü ve Vaziyet'te boşluğu sürükleyerek kaydırmak için araç çubuğundaki **Kaydır** aracı ya da orta tuş kullanılır. Ortak yardımcı: `platform/src/29-lib-multisel.js` (`App.multi`).

**Sonsuz beyaz pencere** (İşlev Şeması): tuval pencerenin tamamıdır ve kâğıt beyazıdır — gri "uzay boşluğu", kutu ya da ekranda pafta çerçevesi yoktur; paneller beyaz pencerenin üstünde yüzen cam kartlardır. Tekerlekle imlecin olduğu noktaya yakınlaşıp uzaklaşın (%2 – %2400), orta tuş / **Boşluk + sürükle** / El aracı ile kaydırın (dokunmatikte iki parmak). Daireler beyaz pencerenin **dışına çıkamaz**; pencerenin kendisi ise sonsuzdur: daireyi pencere kenarında tutunca pencere onunla birlikte kayar ve yeni boş alan açılır. `0` başlangıç görünümüne döner. Pafta çerçevesi / künye yalnızca PNG/PDF çıktısındadır (pafta dışındaki daireleri de kapsar); görünüm projeye yazılmaz. Dar ekranda tuval **tam ekran** yapılabilir. Ayrıntı: `modules/bubble-diagram/README.md`.

Arsa Analizi'nde 15 dakikalık şehir karnesi, kural tabanlı **Sor** kutusu ve işlev yoğunluğu katmanı; Mekân Etüdü'nün kat bloğu kipinde plan alternatifleri galerisi, her iki kipte DXF çıktısı vardır. Üst çubuktaki **Rapor** düğmesi, verisi olan tüm modüllerin paftalarını kapak, içindekiler ve yöntem/kaynaklar sayfasıyla tek çok sayfalı PDF'te toplar.

Siteye girişte marka simgesi ve "archtools" adının yumuşakça belirdiği kısa bir açılış oynar (oturum başına bir kez; `?intro=1` ile zorlanır, `?intro=0` ile kapanır; **Geç** ile atlanır).

**Giriş ve ziyaretçi profili:** Sunucu yapılandırılmışsa siteye ilk girişte kısa bir profil formu açılır (ad soyad ve e-posta zorunlu — e-posta yalnızca Gmail / Hotmail / Outlook / Yahoo / iCloud gibi güvenilir sağlayıcılardan ya da .edu.tr / .gov.tr; kurum, rol isteğe bağlı; kayıttan sonra tarayıcı konum izni sorulur, izin verilirse yaklaşık konum yönetici panelinde görünür; Google hesabı gerekmez) ve KVKK açık rızası alınır. Kullanım süresi, saat dağılımı, cihaz ve kaba konum yalnızca **yönetici panelinde** (`/admin`) görünür. Çizilen şemalar sunucuya gönderilmez. Ayrıntı: [KURULUM.md](KURULUM.md) ve [GUVENLIK.md](GUVENLIK.md). Sunucu yapılandırılmamışsa kapı ve takip kapalıdır; site olduğu gibi çalışır.

**Renk paleti:** İşlev Şeması'nın sol panelindeki **Renkler** sekmesi, [colorpalettes.net](https://colorpalettes.net/)'ten alınan 39 hazır paleti (her biri 5 renk) sunar. Site tasarımı tek tema olan monokrom buzlu camdır; palet seçildiğinde (ya da **Beni renklendir!** açıldığında) düğmelerin şekli ve yeri değişmez, yalnızca renkler seçilen paletten türetilir (yüzeyler, metin, vurgu, kategori renkleri; açık / koyu kipte okunabilirlik denetli). **Sadeleştir** monokroma döner. Kategori ve tek daire renkleri projeyle birlikte JSON'a `extensions.colorPalette` olarak yazılır.


## Derleme ve yayın
```
python3 build.py                 # yalnızca İşlev Şeması (yayın varsayılanı) → public/
python3 build.py --modules all   # tüm modüller (yalnızca yerel geliştirme)
npm test                         # API, Kent Dokusu hesap ve sözdizimi testleri (ağ gerekmez; yayın paketi için önce build)
node tools/dev-server.mjs        # public/ + /api yerel sunucusu (CSP başlıklarıyla)
```
Vercel yalnızca `public/` klasörünü yayınlar (`vercel.json`); `public/` derleme çıktısıdır ve depoya eklenir (Vercel'de derleme adımı yoktur). **Şu an yalnızca İşlev Şeması yayındadır**: diğer modüllerin kodu pakete hiç girmez, rotaları çalışmaz. Yeniden açmak için `python3 build.py --modules islev,kat,...` ve (yeni renk kipine uyarlandıktan sonra) `BUBBLE_ONLY_EXCLUDE` / varsayılan modül listesini güncelleyin. Kurulum: [KURULUM.md](KURULUM.md).

## Klasör yapısı
```
modules/bubble-diagram/src   Modül 1 + ortak çekirdek (core, palet, bilgi tabanı, geometri, skor, pafta, dosya, state)
modules/floor-study/src      Modül 2 — mekân etüdü (mekân ağırlıklı serbest düzen, donatı, isteğe bağlı kat, kütle / izometrik / süreç) mantığı, state eklentisi, pafta sahnesi, arayüz, controller
modules/space-analysis/src   Modül 3 — izometrik motor, analiz, arayüz, controller
modules/site-analysis/src    Modül 4 · 5 · 6 — GIS / OSM / HERE kitaplığı, imar hesabı, yer seçimi, paftalar, dışa aktarma, arayüz, controller
modules/building-design/src  Modül 7 · 8 — tasarım motoru, maliyet motoru, IFC yazıcısı, paftalar, arayüz, controller, proje raporu
modules/site-plan/src        Modül 9 — vaziyet planı: ölçekli veri modeli, pafta sahnesi, çizim araçları, içe alma, PNG / PDF / DXF
modules/collage/src          Modül 10 — kolaj oluşturucu: katman modeli, figür kitaplığı, görsel deposu (IndexedDB), sahne, araçlar, PNG / PDF
modules/board-template/src   Modül 11 — pafta şablonu: panel modeli, hazır şablonlar, araç çıktısı kaynakları (canlı bağlı), sahne, arayüz, PNG / PDF
platform/src                 Kabuk: ortak pafta çerçevesi, harita altlığı (OSM / HERE / Yandex), kırpma düzenleyici, DXF / XLSX / PDF yazıcıları, modül gezgini, kontroller, intro, rota, başlatma
```
JS dosyaları klasörden bağımsız olarak **dosya adındaki sayı önekine** göre birleşir: 00–27 çekirdek ve ortak mantık · 28–29 ortak pafta · 30 state · 31–39 modül mantığı · 40–49 ortak arayüz · 50–59 controller (Modül 1) · 60–79 modül arayüzleri ve controller'ları · 90–99 kabuk ve başlatma. Yeni modül eklemek için `modules/<ad>/src` klasörünü `build.py` içindeki `SRC_DIRS` listesine ekleyin.

## Ortak veri ve JSON
Tüm modüller tek proje nesnesini paylaşır: `project = { meta, spaces[], relations{}, study }`. Kat etüdü ayarları `project.study` içinde durur; böylece geri al / ileri al, otomatik kayıt ve JSON içe/dışa aktarma her modülde aynı çalışır.

Dosya şeması `mimari-asistan.bubble-diagram` v1'dir; `platform: "archtools"` alanı ve modül verileri için `extensions` eklenmiştir:

```json
{
  "schema": "mimari-asistan.bubble-diagram", "version": 1, "platform": "archtools",
  "meta": {}, "world": {}, "spaces": [], "relations": [], "metrics": {},
  "extensions": {
    "floorStudy":    { "floors": [], "assignments": [], "typology": "serbest", "plateRatio": 1.5, "core": {}, "plan": { "unit": "m", "floors": [] }, "metrics": {} },
    "spaceAnalysis": { "harmonyScore": 72, "parts": [], "stats": {}, "perFloor": [], "noise": [], "findings": [] },
    "siteAnalysis":  { "location": {}, "radiusM": 500, "walkMinutes": 10, "template": "konut", "score": 78, "parts": [], "findings": [], "parcel": [] },
    "zoning":        { "parameters": {}, "result": {}, "scenarios": [] },
    "siteSelection": { "candidates": [], "weights": {}, "filters": {}, "ranking": [] },
    "design":        { "version": 1, "parameters": {}, "selected": "", "result": {}, "alternatives": [] },
    "feasibility":   { "assumptions": {}, "result": {} },
    "sitePlan":      { "version": 1, "unit": "m", "scale": 1000, "center": [0, 0], "elements": [ { "type": "bld", "points": [], "floors": 4, "kind": "yeni" } ], "metrics": {} },
    "collage":       { "version": 1, "size": "a3l", "background": "white", "accent": "#D93A1F", "layers": [], "images": {} },
    "boardTemplate": { "version": 1, "size": "a1l", "background": "white", "accent": "#D93A1F", "margin": 72, "gutter": 29, "panels": [ { "type": "view", "src": { "k": "mod", "id": "vaziyet" }, "x": 0, "y": 0, "w": 0, "h": 0 } ], "images": {} }
  }
}
```
`floorStudy` içe aktarılır (kat ataması ve ayarlar geri yüklenir); `spaceAnalysis` yalnızca okunur, içe aktarmada yeniden hesaplanır. `siteAnalysis` (konum, yarıçap, parsel), `zoning` (imar parametreleri ve senaryolar) ve `siteSelection` (adaylar, ağırlıklar, filtreler) içe aktarılır; skorlar ve sıralama yeniden hesaplanır. Parsel koordinatları konum merkezine göre metredir (x doğu, y kuzey). `design.parameters` ve `feasibility.assumptions` içe aktarılır; sonuçlar yeniden hesaplanır. HERE API anahtarı hiçbir zaman JSON'a, paylaşım bağlantısına ya da dışa aktarmaya girmez (yalnızca tarayıcıda `localStorage`). Yeni modül kendi uzantısını `App.extProviders.push(project => ({ anahtar: veri }))` ile ekler.

Ayrıntılar: `modules/bubble-diagram/README.md`, `modules/floor-study/README.md`, `modules/space-analysis/README.md`, `modules/site-analysis/README.md`, `modules/building-design/README.md`.

## Kent Dokusu modülü (`#/kent`)

Haritadan seçilen alanın bina, yol, su ve yeşil verisinden vaziyet paftası (9 stil, 9 harita türü), alan özeti
(iklim, rüzgar, güneş, arazi, hava kalitesi, deprem, yapılaşma oranları) ve 3B bağlam modeli üretir.
Harita katmanı (`modules/kentdoku/src/88-ui-kent-frame.js`): çizilecek alan cam görünümlü bir çerçevedir; içinden sürükleyerek taşınır, köşe ve kenar tutamaçlarından boyutlandırılır; **Oran kilidi** (varsayılan kilitli) kilitliyken çerçeve dikdörtgen kalır, köşe ve kenarlardan en ve boy ayrı ayrı değişir (Shift oranı korur, Alt merkezden boyutlandırır; kenar 50–3000 m). Kilit açılınca alan **serbest biçimli çokgen** olur (3–8 köşe): her köşe ayrı taşınır (üçgen, asimetrik dörtgen…), kenar ortasındaki + köşe ekler, köşeye çift tıklama / çift dokunma siler; kendini kesen biçim, 3000 m'yi aşan dış kutu ve 1000 m²'den küçük alan kabul edilmez. Veri çokgenin dış kutusu olarak indirilir ve `38-lib-kent-clip.js` ile tüm katmanlar çokgene kesilir (alanlar Sutherland–Hodgman, içbükey biçim üçgenlere ayrılarak; çizgiler kenar kesişimlerinden); 2B paftada kırpma, zemin ve sınır çokgendir, 3B zemin çokgen olarak yükseltilir, yoğunluk oranları çokgen alanına göre hesaplanır, ortasında ölçü ve alan (m², ha) canlı okunur, ok tuşları 10 m (Shift 50 m) kaydırır. Çerçeve harita merkezinden bağımsızdır; "Paftayı oluştur" çerçevenin merkezini ve ölçüsünü kullanır. **Ölç** (cetvel): haritaya tıklayarak / dokunarak nokta eklenir, kenar uzunlukları, toplam uzunluk ve alan gösterilir; ilk noktaya tıklamak ya da Enter alanı kapatır, noktalar sürüklenir, Backspace son noktayı siler, Esc bitirir / kapatır. Motor (`engine/src/mapview.js`) bu katman için Leaflet haritasını (`map`) ve eski sabit çerçeveyi (`frameLayer`) dışa verir.

**Çizim ve düzenleme kolaylıkları.** Bina aracında (B) hazır biçimler: kare, dikdörtgen, silindir, elips, L, U, T, H, avlulu, üçgen, altıgen, yamuk, kırık, amorf, kavisli; tıklayınca varsayılan ölçüde yerleşir, sürükleyince kutuya sığar (Shift oranı korur). Taşırken mıknatıs: taşınan nesnelerin bütün köşe ve kenarları komşu köşe ve kenarlara yapışır (köşe-köşe teması öncelikli; Alt kapatır, J basılıyken üç kat güçlü). **J**: seçili nesnelerin yakın köşelerini komşu köşe / kenarlara kaynak eder (boşluk ve bindirme kalmaz). Seçili nesnede yönlü **ölçekleme kutusu** (ekranda en az 64 px; uzaktan bakınca küçülen nesnede köşe tutamaçları gizlenir, kutu kalır), tutamaç isabeti fareyle 12 px, dokunmatikte 20 px; panelde uzunluk / derinlik / açı ile ölçüyle boyutlandırma (Oranı koru). 3B'de tutamaçlar her uzaklıkta ekranda aynı boyuttadır, ışın değmezse 18 px içindeki en yakın tutamaç tutulur; imleç hareketleri kare başına bir kez işlenir. Sürüklerken sabit nesneler bir kez kurulur, her karede yalnızca sürüklenen nesne yenilenir (40 binalı sahnede kare başına ~38 ms → ~3 ms). Hazır biçimler 3B'de de kullanılır (tıkla / sürükle). Taşırken temas yoksa **hizalama kılavuzları**: kutu kenarları ve ortaları diğer tasarım nesnelerininkine hizalanır (kırmızı kesikli çizgi). Seçili nesnenin kenar uzunlukları, nesne ekranda yeterince büyükken kenarların iç yanında yazılır. Binalara renk verilebilir (işlev rengini ezer), işlev listesine yeni işlev eklenebilir (ad + renk, proje JSON'unda `functions`). Açık otoparkta **Otomatik** yerleşim: baskın yön ve en uzun kenarlar × çift / çevre / tek sıra × 90° / 60° / 45° denenir, en çok park yeri veren seçilir; park çizgileri, manevra yolu ekseni ve yön okları (açılı parkta tek yön) her ölçekte çizilir. **PDF referans**: pdf.js (kendi sunucumuzdan, eval kapalı) ile seçilen sayfa görsele çevrilir; ölçek girilirse (ör. 1000 → 1/1000) gerçek boyutta yerleşir.

**Fizibilite** (sol panel ▸ *Fizibilite*). Açık senaryonun yapılaşma parametreleri (Hektar'daki istatistik kategorileri: proje / taban / brüt / iç / net alan, NIA/GFA ve GIA/GFA, emsal, TAKS, kat, yükseklik, daire karması, işlev dağılımı, otopark) yapı tasarımı modülünün maliyet motoruna (`modules/building-design/src/38-lib-b-cost.js`, build.py `MODULE_FILES['kent']`) verilir: metraj, dolaylı giderler, arsa ve tapu harcı, finansman, satış geliri, kâr ve marj, NPV / IRR, başabaş fiyat, kalıntı arsa değeri, duyarlılık. Varsayımlar ve rapor künyesi `project.kent.fiz`'de (JSON: `feasibility`). Sekmede özet kutucukları ve diyagramlar (hedeflerle karşılaştırma, daire karması, işlev, maliyet ve gelir dağılımı, aylık ve kümülatif nakit, kasırga); **Raporu görüntüle** A4 dikey 6 sayfalık resmî biçimli raporu ekranda gösterir (kapak ve künye, yönetici özeti, parametre tablosu, vaziyet planı, bina listesi, metraj tablosu, gelir, finansman, duyarlılık, uyarılar, imza alanları); **PDF** aynı sayfaları vektörel üretir (`engine/src/report.js`, jsPDF + svg2pdf; DejaVu Sans Latin + Türkçe alt kümesi gömülü, `engine/fonts/LICENSE-DejaVu.txt`); **Excel** canlı formüllü kitaptır. Varsayılan fiyatlar ÖRNEKTİR; rapor bunu açıkça yazar.

**Bina ayrıntısı ve otopark.** 3B'de kat bantları (döşeme alnı, 0,35 m) ve modüler çekirdekler (merdiven, asansör 4+ katta, ıslak hacim; çatıdan taşan kuleler, 2B'de renkli modüller; bina panelinde sayı ve asansör). Açık otopark varsayılan olarak **en çok aracı** arar (yön × sıra düzeni × açı 90/60/45/paralel × sıra artığının yeri); kenar boşluğu, ağaç adası, engelli yeri ve üst sınır kapasiteyi bilerek azaltır.

**Arazili güneş hesapları.** Arazi açıkken gölge, güneşlenme süresi ve VSC binaları kendi zemin kotunda hesaplar: gölge ucunun düştüğü yerin kotuna göre gölge yokuş aşağı uzar, yokuş yukarı kısalır; cephe ufkunda ve zemin ızgarasında arazi de engeldir (tepelerin kendi gölgesi: kaba ızgarada 36 yönlü ufuk, 1,5 km erim). Hesap öncesi inceleme alanı + 250 m içindeki mevcut doku yüklenir; sonuç her çalıştırmada aynıdır. 3B'de arazi açıkken gölgeler kotlu zemine de düşer (her karoda yalnızca gölgeyi çizen saydam katman).

**Arazi topoğrafyası** (Konum sekmesi → *Arazi: Topoğrafya / Düz*, *Abartma 1×–3×*, *Eş yükselti: Göster / Gizle*). Yükseklik verisi Mapzen/Tilezen Terrarium karolarından (AWS Open Data, anahtarsız; SRTM, GMTED2010 vb., z14 ≈ 7 m/piksel) tarayıcıda çözülür (`engine/src/terrain.js`). 3B'de harita karoları kotlu ağ olarak çizilir; mevcut binalar ve tasarım binaları en düşük köşe kotuna oturur, açık alan, yol, otopark ve ağaçlar araziyi izler, 3B çizim ve tutamaçlar arazi yüzeyine göre çalışır (kotlar başlangıç noktasına göredir). 2B tasarımda eş yükselti eğrileri (aralık görünen kot farkına göre 1/2/5/10/20/50/100 m, her beşinci eğri kalın ve etiketli) ve koordinat göstergesinde imleç kotu gösterilir. Eğim haritası (Konum → *Eğim*; sınıflar %0–5 · 5–10 · 10–20 · 20–30 · 30+), Ölç aracıyla (M) çizilen açık çizginin **kesit profili** (uzunluk, toplam çıkış/iniş, ortalama ve ≈10 m tabanda en dik eğim) ve seçili nesnenin zemin kotu / kot farkı (yol ve ağaç dizisinde eğim) panelde gösterilir. Sınırlı alanın alan analizi de aynı veriyle ≈160 × 160 ızgarada hesaplanır (Open-Meteo'nun 10 × 10 noktası yalnızca yedek); bu eğriler paftaya, DXF (`ESYUKSELTI`) ve GeoJSON'a girer. Arazi açıkken OBJ / GLB / STL / SketchUp çıktılarında düz zemin kutusu yerine kotlu `Arazi` ağı bulunur. CSP `connect-src`: `https://elevation-tiles-prod.s3.amazonaws.com`.

**Sınırsız altlık** (varsayılan; Konum sekmesi → *Çalışma alanı: Sınırsız / Sınırlı alan*). Alan sınırlandırılmadıysa çerçeve yoktur: Tasarım ve 3B görünümlerinde harita altlığı (Esri sokak / uydu ya da yok) her yöne uzanır; mevcut binalar, yeşil ve su alanları kaydırdıkça ve yakınlaştırdıkça 400 m'lik hücreler halinde yüklenir (`80-ctl-kent-stream.js`; en yakın hücre önce, görünüm 3 km'den genişse yalnızca harita; en çok 140 hücre bellekte). Veri motoru z14 vektör karolarını, ayrıştırılmış özelliklerini ve GBA satır gruplarını önbellekte tutar. Pafta, alan özeti ve ölçekli çıktılar için **Sınırlı alan**'a geçilir ya da "Paftayı oluştur" görünümün ortasında bir alan açar; çerçeve yalnızca o zaman görünür.

**3B'de çizim ve düzenleme** (`79-ctl-kent-3d.js`, `engine/src/view3d.js`): 3B zemini harita karolarıdır; bütün çizim araçları 3B'de de çalışır (zemine tıklayarak köşe; çift tıklama / Enter bitirir). Nesneye tıklayıp sürükleyerek taşınır; tek seçili nesnede **tutamaçlar**: köşe, kenar (paralel öteleme), döndürme halkası, bina ve ağaç **yükseklik konisi** (yukarı-aşağı çekince kat artar / azalır), yol genişliği, ağaç aralığı; sürüklerken ölçü etiketi. Boşlukta sol tuş kamerayı döndürür, sağ tuş kaydırır. 2B'de aynı tutamaçlar (+ köşe ekleme, kenar çizgisinden öteleme, kat +/−). Geometri işlemleri 2B ve 3B'de ortaktır (`kent.dsnHandles`).

**Kullanım kolaylıkları**: **Ölç** (M) — tasarım görünümünde nesne oluşturmadan uzunluk ölçer, ilk noktaya tıklayınca alanı da verir (Esc siler). Dokunmatik ekranda iki parmakla kaydırma ve yakınlaştırma (ikinci parmak gelince birincinin başlattığı işlem bırakılır). Tasarım görünümünün konumu ve yakınlığı tarayıcıda saklanır; sayfa yenilenince aynı yerde açılır. 3B yükseklik konisi göreli çalışır; Shift ile dört kat ince.

**Canlı parametreler**: paneldeki sayısal değerlerin altında kaydırıcı vardır; sürükledikçe model 2B ve 3B'de hemen güncellenir, bırakınca tek geri-al adımı oluşur (`ctl.kentLive`, SNAPSHOT + geçmişe yazılmayan ara durumlar). Üretim zonunun parametreleri (emsal, kat, derinlik, çekme…) ya da biçimi değişince binalar aynı yerleşim düzeniyle anında yeniden üretilir.

**Tasarım katmanı** (görünüm: **Tasarım**; sol panel: **Tasarım · İstatistik · Simülasyon**). Bağlam paftasının üstünde, yerel metre düzleminde senaryo çizimi:
- **Araçlar** (yüzen cam araç çubuğu, kısayollar `?`): proje sınırı (S), üretim zonu (Z), bina (B), park (P), otopark (O), yol (R), ağaç (T), ağaç dizisi (L), istatistik zonu (I), yıkım (Y), referans görsel (PNG/JPEG). Çokgen tıklayarak ya da boşlukta sürükleyerek dikdörtgen; Shift 15° açı; köşe / kenar ortası / kenar yapışması (bağlam binalarına da; Alt geçici kapatır); seç, taşı, köşe ekle / sil, kutu seçimi, çoğalt, kilitle, gizle, ok tuşlarıyla kaydır, geri al.
- **Üretim** (`37-lib-kent-dsn.js`): zon isteğe bağlı ızgaraya bölünür (yol genişliği, hücre ölçüsü); her bloğa seçili tipolojilerden (lamel, L, U, avlulu, nokta) hedef emsale en yakın olanı yerleşir; kat adedi hedef KAKS, kat aralığı ve en yüksek bina sınırından. Bina: kat, zemin / normal kat yüksekliği, düz / beşik / tek eğimli çatı, işlev (konut, karma, ofis, ticaret, eğitim, sağlık, sosyal, sanayi), ayrıntı düzeyi (nötr, katlı, tip plan, bağlam). **Tip plan** (koridorlu, galerili, kesitli): kaçış uzaklıklarına göre çekirdek, daire karmasına göre daire sayısı, net alan, plan çizgileri.
- **Otopark**: açık (tek sıra, çift sıra, çevre; 30–90° açı, yer ve manevra yolu ölçüsü; yerler tek tek yerleştirilir) ya da bodrum / katlı / yükseltilmiş (alan × kat / araç başına alan). **Yol gürültüsü**: hız, günlük trafik, ağır taşıt ve sert zemin oranından 10 m'deki düzey ve hedef dBA'ya düştüğü uzaklık (bant olarak çizilir; kaba kestirim).
- **Mevcut binalar**: haritadan gelen binaya tıklayıp tasarıma alma (düzenlenebilir kopya + yıkım) ya da yıkma; "sınır içindeki mevcut binaları gizle". Yıkılanlar 2B, 3B, simülasyon ve çıktılardan çıkar.
- **İstatistik**: brüt / net alan, emsal, TAKS, ortalama kat ve yükseklik, daire (tipe göre), çekirdek, otopark (gerekli / sağlanan), park, yeşil oranı, yol, ağaç; hedefler ve denetimi, daire karması (hedef ↔ gerçekleşen), işlev dağılımı, istatistik zonları, **senaryo karşılaştırma** (en çok 10, temel senaryoya göre fark), Excel. Kadran tasarımda emsal / hedef oranını gösterir.
- **Senaryolar**: kopyala, boş senaryo (sınır korunur), yeniden adlandır, favori, sil; her biri geri al geçmişinde.
- **Simülasyon** (`36-lib-kent-sun.js`): tarih (mevsim kısayolları), saat ve saat dilimiyle anlık gölge (2B ve 3B güneş), zeminde ve cephelerde doğrudan güneş saati (ısı haritası), cephelerde VSC (CIE kapalı gök; engelsiz dikey yüzey ≈ %39,6). Düz zemin, prizma binalar.
- **3B**: tasarım binaları (kat çizgileri, çatılar), park, otopark yerleri, yol, ağaçlar, sınır; renklendirme ve simülasyon renkleri; bağlam verisi yokken de çalışır.
- **Çıktılar**: Excel (özet, hedefler, bina listesi, daire karması, karşılaştırma), IFC4 (bina → kat → kat kütlesi, özellik kümesi); pafta (SVG/PDF/PNG), DXF (`T_*` katmanları, binalar yükseklikli, kat çizgileri kotlu), GeoJSON (`tasarim_*` katmanları) ve 3B (OBJ, SketchUp DAE, STL) çıktıları tasarımı da içerir.
- Veri `project.kent` (senaryolar, nesneler, hedefler) olarak otomatik kayda ve JSON'a (`extensions.kentDesign`) yazılır; referans görseller IndexedDB'de durur, JSON'a gömülür. Testler: `tests/kent-dsn.test.mjs`.
- **Planlama asistanı** (paftadaki **Asistan** düğmesi; `83-ui-kent-ai.js`, `84-ctl-kent-ai.js`, sunucu `api/kent-ai.js`): Claude ile sohbet; asistan projeyi, bağlamı ve istatistikleri okur, nesne ekler / değiştirir / siler, zonlarda bina üretir, hedefleri ve senaryoları yönetir, simülasyon çalıştırır. Araçlar tarayıcıda çalışır; sunucu her turu Claude API'ye iletir (anahtar sunucuda, ziyaretçi kimliği ve hız sınırlarıyla). **Onay iste** kipinde her değişiklik önce sorulur; hepsi Ctrl+Z ile geri alınır. Kurulum: [KURULUM.md](KURULUM.md) (`ANTHROPIC_API_KEY`). Testler: `tests/kent-ai.test.mjs`.
- **Render** (3B görünümde **Render** düğmesi; `81-ctl-kent-render.js`, `82-ui-kent-render.js`, sunucu `api/kent-render.js`): o anki 3B görünüm Stability AI'ın Structure hizmetiyle fotogerçekçi görsele çevrilir (kütle ve bakış korunur). Stiller: gündüz, gün batımı, bulutlu, kış, gece, beyaz maket, suluboya; isteğe bağlı açıklama ve "biçime bağlılık". Senaryo başına galeri (IndexedDB), önce / sonra, indir, aynı ayarla yeniden üret. Kurulum: `STABILITY_API_KEY` ([KURULUM.md](KURULUM.md)). Testler: `tests/kent-render.test.mjs`.
- hektar.ai'daki hesap sunucusu, harita katmanı kataloğu, ekip / paylaşım ve abonelik özellikleri buraya alınmadı (sunucu ve hesap gerektirir).

Dışa aktarım: SVG, PDF (1:200 – 1:10000; sayfa en çok 5080 mm), PNG, DXF, OBJ, SketchUp (COLLADA .dae — .skp kapalı bir biçim olduğu için tarayıcıda yazılamaz; SketchUp'ta Dosya › İçe aktar ile açılır), STL, GeoJSON. Alan genişliği 100 m – 3000 m.

- Arayüz: `modules/kentdoku/src/` (`39-state-kent.js`, `86-ui-kent.js`, `87-ctl-kent.js`, `styles.shared.css`).
  Uygulamanın kendi bileşenlerini ve glass belirteçlerini kullanır; kabuk kaydı `47-ui-shell.js`, rota `90-router.js`.
- Hesap motoru: `modules/kentdoku/engine/src/` (ES modülleri). Paketlenmiş hâli `modules/kentdoku/dist/` altında
  depoya işlenir; `build.py` bunu `public/assets/kent/` altına kopyalar ve giriş dosyasını `App.config.kent.engine`
  olarak enjekte eder. Motor yalnızca modül açıldığında, three.js yalnızca 3B istenince yüklenir.
- Motoru yeniden paketlemek (yalnızca `engine/src` ya da bağımlılık değişince):
  `cd modules/kentdoku/engine && npm install && npm run build`, ardından `python build.py`.
- Yayın varsayılanı artık `islev,kat,kent` (İşlev Şeması, Mekân Etüdü, Kent Dokusu). Yalnızca İşlev Şeması için: `python build.py --modules islev`.

Veri kaynakları (API anahtarı yok): Overture Maps (bina, yol, arazi), GlobalBuildingAtlas / TU Münih (bina ve
yükseklik; yükseklik verisi ticari olmayan kullanım lisansıyla listelenir), Open-Meteo (iklim, yükseklik, hava),
USGS (deprem), Esri (altlık karoları), Nominatim / Photon (adres arama).

## Araç galerisi (araçlar arası geçiş)

Üst bardaki "Araçlar" tetikleyicisi tam ekran, hareketli bir menü açar (`platform/src/48-ui-gallery.js`,
stiller `platform/src/styles.glass.css` sonunda). Araçlar perspektif çizim ızgarası üzerinde yatay dizilmiş
paftalardır; sürükleme, tekerlek, ok tuşları ve alt listeyle gezilir, Enter ya da "Aracı aç" ile seçilir, Esc kapatır.
Kitaplık kullanılmaz (ham WebGL); pafta görselleri tema renkleriyle 2B tuvale çizilir, dosya indirilmez.
WebGL yoksa menü sade liste olarak çalışır; "hareketi azalt" tercihinde bükülme ve salınım kapanır.
Yeni bir modül eklendiğinde galeriye kendiliğinden girer; kendine özgü çizim için `drawArt` içine bir dal eklenir.

## Açılış animasyonu

`platform/src/48-ui-intro.js` + `platform/src/intro.html`: siyah zeminde dönen tel kafes küre → kürenin düğümleri
"archtools" harflerine akar ve küre kaybolur → yazı "o" harfinin boşluğundan izleyiciye doğru büyür, zemin
saydamlaşır ve siteye girilir. Kitaplık yok (2B tuval). Oturum başına bir kez oynar; `?intro=1` zorlar,
`?intro=0` kapatır, `?introslow=6` ağır çekimde oynatır. Herhangi bir tuş, tıklama ya da "Geç" yarım saniyelik
kısa dalışa atlar; "hareketi azalt" tercihinde yalnızca yazı kısa süre görünür.
Süreler dosyanın başındaki `T` nesnesindedir.
