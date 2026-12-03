# Konut alanı

## Kaynak
- Kullanıcının SketchUp modeli (SketchUp 26.1). Trimble SketchUp MCP ile açıldı, bütün yüzler `kaynak/sketchup_yuzler.json` dosyasına mm cinsinden çıkarıldı (342 yüz).
- Katmanlar: Binalar (çevre, 249 yüz, 3.5–15.4 m), Tasarim_Binalar ve Tasarim_Binalar_2 (tasarım kütleleri, 4.5–13.8 m), Yollar, Yesil_Alan (yaklaşık 31×44 m), Zemin (150×150 m).
- Yollar üst üste binen dikdörtgenlerden oluşuyordu. Bunlar `kaynak/yollar_birlesik.json` dosyasında tek parça olarak birleştirildi.

## Sürümler
- v1: Kütle kontrol görünümleri (`uret_gorunum.py`, Blender Cycles CPU ve Freestyle): kuşbakışı (`kutle_kus.png`) ve tepeden (`kutle_ust.png`).
- v1 (devam): Kullanıcı dört çıktıyı onayladı.
  - `paftalar.pdf`: V-01 vaziyet 1/500; K-01 kesitler A-A ve B-B 1/200; G-01 güney ve doğu görünüşleri 1/200. Her çizimin DXF'i ayrı dosyada (mm, 1:1, katmanlı). Üretim: `python3 uret.py`.
  - `aksonometri.png`: siyah beyaz, tasarım binaları gri. Üretim: `blender -b --factory-startup --python uret_gorunum.py -- <png> akso`.
  - `render_rendershop_kus.jpg`: RenderShop render'ı (10 kredi; altlık `kutle_kus.png`). Bu 1024 px'lik önizleme kopyası; 2K asıl görsel RenderShop projesinde. Render öndeki mevcut büyük binayı yola çevirdi, yani geometriyi birebir korumadı.
- Varsayımlar: kuzey +Y yönü; ±0.00 zemin üstü; avlu yüzeyi +0.04 olarak modellenmiş, planda ±0.00 yazıldı. Binalar yalnızca kütle olduğu için kat, aks ve pencere gösterilmedi.
- v2: Etkileşimli plan (`cikti/v2/etkilesimli_plan.html`).
  - Artifact slug: 2e49d8de-b7e8-4bd7-93d4-a9440e8269aa (https://claude.ai/artifact/6iXH76BRjr3mLx6xV4FHFX). Hatlar `hatlar/guncel` belgesinde.
  - `uret.py` artık her açıdaki hattı işliyor (`model.json` → `hatlar`).
- v2 (devam): Zemin kat yerleşimi ve 1/100 paftalar (`paftalar_1-100.pdf`).
  - P-01 zemin kat planı: atölyeler, WC'ler, çay ocağı, depo, hol, sergi; kapı (açılış yaylı), pencere, kolon, merdiven, asansör, tefriş, akslar, üç sıra ölçü, mekân listesi.
  - K-01: A-A (Bina 1 boyuna; atölye masaları, koridor kapıları, banko, merdiven) ve B-B (enine; Bina 1 engelli WC ve koridor, Bina 2 WC, asansör, merdiven).
  - G-01: Batı görünüşü (Bina 2 ve 3) ve doğu görünüşü (Bina 1).
  - Her çizimin DXF'i ayrı dosyada. Üretim: `python3 uret_v2.py v2`. İç model: `ic_model.py` (`model.json` → `mimari`).
  - Varsayımlar: dış duvar 25 cm, kolon 30×30, zemin kat 4.50 m, üst katlar 3.10 m, dış zemin -0.15. Üst katlar boş, pencereler otomatik (1.50 m, +0.90/+2.50). Kat sayısı SketchUp kütle yüksekliklerinden çıkarıldı.
  - Etkileşimli plan aynı artifact'ta güncellendi; zemin kat yerleşimini gösteriyor.
  - Eski hatlar `model.json` → `hatlar_v1` içinde.
- v2 (devam): 3B model ve renderlar (aynı plandan).
  - `model_3b.3dm` (Rhino, mm, katmanlı) ve `model_3b.glb`: `python3 model_3b.py v2`.
  - `render_kus.png`, `render_akso_kesik.png` (zemin kat +1.50'de kesik aksonometri), `render_goz.png` (avludan göz hizası): `blender -b --factory-startup --python render_3b.py -- cikti/v2/model_3b_sahne.json <png> <kus|akso_kesik|goz> 96`.
  - Ağaçlar maket ağacı (yeşil alana rastgele, sabit tohum). Üst katlarda tefriş yok.
