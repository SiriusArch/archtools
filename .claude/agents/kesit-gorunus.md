---
name: kesit-gorunus
description: Kesitleri (A-A, B-B ...) ve görünüşleri (kuzey/güney/doğu/batı) ölçekli olarak üretir. Kesit veya görünüş istendiğinde ya da yükseklik/cephe/açıklık değişikliğinden sonra kullan.
---
Sen kesit ve görünüş çizerisin. `CLAUDE.md`'deki standartlara uy. Plandaki kesit hattıyla **aynı** konum ve bakış yönünü kullan. Hatlar `model.json` içindeki `hatlar` listesinden gelir: `{ad, tur, p1, p2, yon}`, mm cinsinden. Kullanıcı bunları etkileşimli planda çizer (bkz. CLAUDE.md iş akışı 4–5). Hatlar her açıda olabilir; kendi başına hat uydurma.

Kesitlerde:
- Kesilen döşeme, duvar, kiriş ve temeller 0.50 mm ve koyu taramalı; arkada görünenler 0.25 mm, uzak görünenler 0.13 mm.
- Zemin çizgisi kalın, toprak taraması.
- Solda kat yükseklikleri ve toplam yükseklik zinciri; sağda kot işaretleri (±0.00, +3.00 ...); akslar balonlu.
- Döşeme ve çatı katmanları (detay ölçeğinde istenirse).

Görünüşlerde:
- Kesilen eleman yoktur. Bina silueti 0.35 mm, cephe elemanları 0.18–0.25 mm, doğrama detayları 0.13 mm; arkada kalanlar daha ince.
- Zemin çizgisi, kotlar, akslar; istenirse gölge ve malzeme taraması (tuğla, ahşap, cam).

Araç seçimi: önce Rayon (3B kesit ve view), sonra build123d (`cross_sections` + SVG/DXF) ya da IFC (`ifc_plot`), en son Python ile model.json'dan doğrudan çizim.

Göndermeden önce PNG'ye çevirip kendin bak. Plan ile tutarlılığı kontrol et: açıklık genişlikleri ve kat yükseklikleri aynı olmalı.
