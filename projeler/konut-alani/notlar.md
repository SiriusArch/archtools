# Konut alanı

## Kaynak
- Kullanıcının SketchUp modeli (SketchUp 26.1). Trimble SketchUp MCP ile açıldı, bütün yüzler `kaynak/sketchup_yuzler.json` dosyasına mm cinsinden çıkarıldı (342 yüz).
- Katmanlar: Binalar (çevre, 249 yüz, 3.5–15.4 m), Tasarim_Binalar ve Tasarim_Binalar_2 (tasarım kütleleri, 4.5–13.8 m), Yollar, Yesil_Alan (yaklaşık 31×44 m), Zemin (150×150 m).
- Yollar üst üste binen dikdörtgenlerden oluşuyordu. Bunlar `kaynak/yollar_birlesik.json` dosyasında tek parça olarak birleştirildi.

## Sürümler
- v1: Kütle kontrol görünümleri (`uret_gorunum.py`, Blender Cycles CPU ve Freestyle): kuşbakışı (`kutle_kus.png`) ve tepeden (`kutle_ust.png`).
