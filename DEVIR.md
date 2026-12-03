# Devir notu: yeni sohbete aktarım (03.12.2026)

Bu dosya önceki sohbetin özetidir. Yeni sohbette önce bunu, sonra `CLAUDE.md` dosyasını ve ilgili projenin `notlar.md` dosyasını oku.

## Nerede
- Depo `siriusarch/archtools`. Bütün çalışma `claude/determined-archimedes-2iap5y` dalında; yeni oturumda **bu dal açılmalı**: `git fetch origin claude/determined-archimedes-2iap5y && git checkout claude/determined-archimedes-2iap5y`.
- Projeler `projeler/konut-alani/` (tamamlandı, v2) ve `projeler/kampus/` (**aktif**).
- Asistanın kuralları `CLAUDE.md` dosyasında: Türkçe yazılır, ücretli araçtan önce sorulur, her çizim PNG'ye çevrilip kontrol edilir, sürümler `v1`, `v2` ... olarak tutulur, tek kaynak `model.json`'dır.

## Kullanıcının kalıcı istekleri
- **İzin sorma, doğrudan yap** ("izinleri hep kabul et", "hala izin soruyosun sormadan yap"). İstisna: ücretli araçlar (RenderShop, MyArchitectAI, Replicate). Bunlarda maliyet söylenir ve onay alınır.
- Çıktılar dosya olarak istenir: PDF, PNG, DXF, .3dm. Rhino eklentisi istenmez. Kullanıcı Windows ve Rhino kullanıyor.
- Sunum kalitesi ArchDaily düzeyinde olmalı: siyah poche, ince kalem hiyerarşisi, açık gri tefriş, insan ve ağaç siluetleri.
- Önce plan çizilir. Kesit ve görünüş yerini kullanıcı etkileşimli plan üzerinde çizerek seçer. Sonra 3B model gelir.
- Araçların karşılaştırmalı sunulmasını seviyor.

## Aktif proje: Atölye ve Konaklama Kampüsü (`projeler/kampus/`)

### Program (v1, `program.json` → `uret_program.py`)
- Tek katlı, geniş açılı, asimetrik, modüler pavyonlar. Yapı modülü 3.60 m, planlama modülü 0.60 m.
- Pavyonlar:
  - A Giriş: lobi, bekleme, teknik
  - B Sergi: sergi, satış, depo, danışma
  - C Kafe
  - D Çocuk atölyesi
  - E Yetişkin atölyesi
  - F Konaklama: 5 oda × 4 yatak, salon, duşlar, çamaşır
- Kafe, çocuk atölyesi, yetişkin atölyesi ve konaklamada birer tip WC çekirdeği var:
  - 7.20 × 4.70 m.
  - 2 engelli + 2 kadın + 2 erkek.
  - Temiz-kirli ayrımlı. Kirli yüz dış duvara dayanır, personel kapısı sokağa açılır.
- Hedefler: net 644 m², brüt 741 m².

### Arazi (P-01, `arazi.py` → `uret_arazi.py`)
- Kaynak, kullanıcının SketchUp dosyası: `kaynak/arazi.skb`.
- Yeşil alan 30 × 40 = 1200 m²'lik parsele dönüştürüldü.
- Yerel koordinat (mm):
  - Orijin eski yeşil alan merkezi, 4.70° döndürülmüş.
  - Parsel x −15000..15000, y −20000..20000.
- Ada dört yandan sokakla çevrili.
- Dört köşe girişi. Kademe **kullanıcının saha bilgisi**; model analizi tersini veriyordu:

  | Giriş | Köşe | Kademe | Ağız |
  |---|---|---|---|
  | G4 | GB | ana | 6.0 m |
  | G3 | GD | 2 | 4.5 m |
  | G2 | KD | 3 | 3.5 m |
  | G1 | KB | 4 | 2.5 m |

  - Ana cephe güney.

### Zemin kat planı (P-02 v3, 1/100 A1)
- Üretim: `python3 yerlesim.py && python3 uret_plan.py v3`.
  - `yerlesim.py` → `model.json["yerlesim"]`.
  - Çıktılar `cikti/v3/` klasöründe: `plan_1-100.pdf`, `pafta_P-02_zemin_kat.png`, `plan_zemin_kat.dxf`, `mekan_listesi.json`.
- Yerleşim:
  - Altı pavyon bir iç avlunun çevresinde.
  - A lobi G4 köşesinde, çapraz cephe ve rüzgârlıkla.
  - B sergi güney cephesinde.
  - C kafe ve teras G3'te.
  - D çocuk atölyesi ve çocuk parkı G2'de.
  - E yetişkin atölyesi kuzeyde. E ile park arasında geçit var.
  - F konaklama batıda, sessiz tarafta.
- Sonuçlar: brüt 782 m², TAKS 0.65, avlu 175 m², park 64 m².
- Ödünler ve varsayımlar:
  - Park 64 m², hedef 80 m² idi.
  - F odaları 16.3 m², 2 ranza.
  - Kafe servisi depodan avluya çıkıyor.
  - E'ye kuzeyden şed ışığı.
  - Teknik oda F'de.
  - Taşıyıcı duvar; kolon yalnızca galeride.
  - A1 28.5 m² = lobi 23.0 + rüzgârlık 5.5.

### Etkileşimli plan (düzenleyici), **şu an kullanıcıda**
- Adres: https://claude.ai/artifact/WbK2eYuNUdo4jYJYkzj8Ba (slug `efa36b72-a743-4ffd-bd4e-9e00cf29e6a1`). Yetenekler: db, user, downloads.
- Üretim: `python3 projeler/kampus/etkilesimli.py v3` (`etkilesimli_sablon.html` kullanır) → `cikti/v3/etkilesimli_plan.html`.
- Yeniden yayın: `publish_files` aynı slug ile yapılır, `base_version` için önce `get_artifact` çağrılır.
- Kullanıcının yapabildikleri:
  - Pavyon köşesi, bölme, kapı, pencere, mekân adı, WC çekirdeği taşıma.
  - Not iğnesi bırakma.
  - Kesit ve görünüş hattı çizme.
- "Claude'a gönder" iki belge yazar:
  - `duzenleme/guncel`: bütün plan, mm. Öğelerde `degisti` ve `yeni` bayrakları ve `g` (bağlı pavyon/çekirdek) alanı var.
  - `hatlar/guncel`: `{ad, tur: kesit|gorunus, p1, p2, yon}`.
- Okuma: `db_get(slug, "duzenleme/guncel")`. Kullanıcı JSON yapıştırırsa o kullanılır.

## Sıradaki adımlar (kampus)
1. Kullanıcı "gönderdim" deyince `duzenleme/guncel` ve `hatlar/guncel` okunur. Değişiklikler `yerlesim.py`'ye işlenir:
   - Pavyon poligonları, `bol`/`kapi`/`pen`/`mek` çağrıları, çekirdek O/u/v değerleri.
   - Notlardaki istekler.
   - Sonra **v4** üretilir: `uret_plan.py v4`.
   - Gerekirse `etkilesimli.py v4` çalıştırılır ve aynı artifact güncellenir.
2. Hatlardan kesit ve görünüşler üretilir. Ölçek hat boyuna göre: ≤50 m için 1/200.
   - Kampüs için henüz kesit betiği yok. `konut-alani/uret.py` ve `uret_v2.py` örnek alınabilir.
   - Pavyon yükseklikleri (etkileşimli plandaki varsayım): A 4.20, B 4.80, C 3.90, D 4.20, E 5.40 (şed), F 3.60 m.
3. 3B model (.3dm, .glb) ve renderlar üretilir. Örnek betikler: `konut-alani/model_3b.py` ve `render_3b.py` (Blender Cycles CPU, `use_denoising=False`).
4. `notlar.md` güncellenir, sonra commit ve push yapılır.

## Bekleyen kararlar
- RenderShop fotogerçekçi render teklifi cevapsız. Render başına 10 kredi, hesapta 40 kredi var. **Onaysız harcanmaz.**
- Replicate ve MyArchitectAI anahtarları eklenmedi. Gerekirse `request_credential` ile istenir.

## Konut alanı (tamamlandı)
- `projeler/konut-alani/notlar.md` dosyasına bak.
- Çıktılar:
  - v1: vaziyet, kesit, görünüş, aksonometri, RenderShop render.
  - v2: zemin kat 1/100, A-A/B-B, iki görünüş, .3dm/.glb, Blender renderları.
- Etkileşimli planı: https://claude.ai/artifact/6iXH76BRjr3mLx6xV4FHFX
