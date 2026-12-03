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
