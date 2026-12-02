# Rhino · Ölçekli Çizim Üreticisi

`olcekli_cizim.py`: Rhino 8 modelinden **plan**, **kesit** ve **görünüş** çizimlerini 2B çizgi olarak üretir ve her biri için ölçekli bir **A3 Layout** açar.

## Çalıştırma
1. Rhino 8'de modeli aç.
2. Komut satırına `RunPythonScript` yaz ve `olcekli_cizim.py` dosyasını seç.
3. Sırayla şunları sorar:
   - **Nesneler:** Seç ya da Enter'a bas (Enter tüm görünür nesneleri alır).
   - **Ölçek:** Varsayılan 1/50. Çizim A3'e sığmazsa betik kendisi 1/100, 1/200 ... seçer.
   - **Plan kotları:** Zemine göre metre cinsinden, virgülle ayrılır. Örnek: `1.2, 4.2, 7.2`.
   - **Görünüşler:** `GKDB` (Güney, Kuzey, Doğu, Batı); hepsi ya da bir kısmı.
   - **Kesitler:** Kesit hattının 2 noktasını tıkla, ardından bakılacak tarafa tıkla. A-A, B-B ... diye devam eder; bitirmek için Enter'a bas.

## Çıktı
- Çizimler modelin sağına 1:1 boyutta yan yana yerleşir. Her çizim bir grup halindedir.
- Katmanlar `OLCEKLI_CIZIM::<çizim adı>::` altında oluşur:
  - `Kesilen`: 0.50 mm
  - `Gorunen`: 0.18 mm
  - `Tarama`: kesilen elemanlar için siyah dolgu
  - `Yazi`
- Kesit hatları `OLCEKLI_CIZIM::Kesit hatlari` katmanına çizilir.
- Her çizim için **A3 Layout** açılır: ölçeği kilitli bir detay penceresi, çerçeve ve "AD / ÖLÇEK" yazılı başlık bandı içerir.
- Kalem kalınlıklarını görmek için `PrintDisplay` komutuyla baskı görünümünü aç.
- Bütün işlem tek `Undo` ile geri alınır.

## Desteklenen geometri
Brep, Extrusion (Rhino duvar ve döşemeleri), SubD, Mesh (20.000 yüze kadar) ve bloklar desteklenir. Kesilen elemanların taranabilmesi için katıların kapalı olması gerekir.

## MCP ile kullanım
Rhino MCP bağlıysa Claude'dan Rhino'da şu komutu çalıştırmasını isteyebilirsin (örneğin `run_command` aracıyla):

```
_-RunPythonScript "C:\yol\olcekli_cizim.py"
```

Betiğin soruları Rhino komut satırında görünür.

> Betik Rhino 8 RhinoCommon API'siyle yazıldı. Bulut ortamında Rhino olmadığı için burada çalıştırılmadı, yalnızca söz dizimi denetlendi. İlk denemede hata çıkarsa Rhino komut satırındaki mesajı paylaş.
