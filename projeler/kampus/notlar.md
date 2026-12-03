# Atölye ve Konaklama Kampüsü — notlar

## İstek (v1)
1200 m² arazi; tek katlı, geniş açılı, asimetrik, modüler pavyonlar. İhtiyaç listesi m² ile.
Kafe, konaklama, çocuk ve yetişkin atölyelerinde birer WC çekirdeği (2 engelli + 2 kadın + 2 erkek),
ortak koridorlu, hiyerarşik, temiz-kirli ayrımlı.

## Tek kaynak
`program.json` → `uret_program.py v1` → `cikti/v1/ihtiyac_programi.pdf` (P-00, P-00b)

## Sonuç (v1)
- Net 644 m², brüt 741 m² (+%15 duvar/iç dolaşım), TAKS ≈ 0.62
- Koridorlar 115 m² (2.40 m), çocuk parkı 80 m², peyzaj/avlu 264 m² (%22)
- WC çekirdeği 7.20 × 4.70 m, 33.84 m² net

## Varsayımlar
- Ergonomi ölçütleri: Neufert ve TS 9111 (engelli WC 1.80×2.20, Ø150 dönme dairesi, kapı 90 cm).
- Konaklama: 5 oda × 4 yatak; ortak salon, 4 duş, çamaşır.
- Teknik oda (8 m²) önerilen ek birim.
- İmar (TAKS, çekme mesafeleri) bilinmiyor; TAKS 0.62 yüksek olabilir.

## Tasarruf seçenekleri
- İki atölye tek WC çekirdeğini paylaşırsa: −34 m² net / −39 m² brüt.

## Sürümler
- v1: ihtiyaç programı + tip WC çekirdeği + ilişki şeması.

## Arazi (v1, P-01)
- Kaynak: kullanıcının SketchUp dosyası `kaynak/arazi.skb` (konut-alani ile aynı kent dokusu, farklı orijin).
  Yüzler `kaynak/arazi_yuzler.json`; `arazi.py` yerel koordinata çevirir (orijin eski yeşil alan merkezi, 4.70° döndürülmüş).
- Mevcut yeşil alan 31.3 × 43.6 = 1365 m² → parsel 30 × 40 = 1200 m², ortasına oturtuldu.
- Ada dört yandan sokakla çevrili. Sokak aksları (yerel mm): batı −17750, doğu +17250, kuzey +24750, güney −23250.
- Giriş analizi: sokak orta çizgisi ağı, talep = çevre binalar (taban × kat) + şehir dışına uzanan sokak uçları,
  ağırlıklı 4-medyan. Sonuç dört köşe: G1 KB %36 (ana), G2 KD %27, G3 GD %22, G4 GB %15.
  Giriş ekseni kavşak merkezine bakar; köşelerde 3.5 m pah. Bulgular `model.json` → `arazi`.

## Arazi v2 (kullanıcı düzeltmesi)
- Kullanıcı: akış güçten zayıfa G4 → G3 → G2 → G1. Model tahmini (yalnız bina alanı) tersini veriyordu;
  kademe kullanıcının saha bilgisine göre (`arazi.py` KULLANICI_SIRA). Güney cephesi ana yüz.
- G4 (GB) ana giriş, ağız 6.0 m; G3 (GD) 4.5 m; G2 (KD) 3.5 m; G1 (KB) 2.5 m.
- Yerleşim sonucu: lobi G4'e; kuzey köşeler sakin taraf (konaklama için uygun).
