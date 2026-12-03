"""kampus: yerlesim (zemin kat) tasarimini model.json -> "yerlesim" bolumune yazar.

Kullanim: python3 yerlesim.py
Tasarim kararlarinin tek yeri burasi; uret_plan.py yalnizca model.json'u okur ve cizer.

Yerel koordinat (mm): parsel x -15000..15000, y -20000..20000, +y kabaca kuzey (arazi.py).
Girisler: G4 GB (ana), G3 GD, G2 KD, G1 KB.

Kurgu: parsel kenarlarina oturan tek katli pavyonlar bir avlunun cevresinde halka olusturur.
 - A Giris  : GB kosesinde, G4'e bakan kosegen (~135 derece) cepheli mentese pavyon
 - B Sergi  : guney (ana cadde) cephesi, avluya kirik cephe
 - C Kafe   : GD kosesinde, G3'e bakan kosegen cephe + teras
 - D Cocuk  : dogu; kuzeyinde KD kosesindeki citli cocuk parki (G2 cocuk girisi)
 - E Yetiskin: kuzey; avluya kirik (155 derece) cephe
 - F Konaklama: bati, sessiz taraf; KB kosesinde G1'e bakan kosegen giris
Her WC cekirdeginin arka (kirli) yuzu dis duvara dayanir: personel sokaktan girer.
"""
import json
import math
import os

KOK = os.path.dirname(os.path.abspath(__file__))
MP = os.path.join(KOK, "model.json")

pavyonlar, bolmeler, mekanlar, kapilar, pencereler, tefris, etiketler = [], [], [], [], [], [], []


def pav(kod, ad, poly):
    pavyonlar.append({"kod": kod, "ad": ad, "poly": poly})


def bol(pts, tip="duvar", k=100):
    bolmeler.append({"p": pts, "tip": tip, "k": k})


def mek(ad, kod, p, kucuk=False):
    mekanlar.append({"ad": ad, "kod": kod, "p": p, "kucuk": kucuk})


def kapi(p, w, sw, tip="tek", mentese="-"):
    """p: duvar ekseninde kapi ortasi; sw: kanadin acildigi taraftaki bir nokta."""
    kapilar.append({"p": p, "w": w, "sw": sw, "tip": tip, "mentese": mentese})


def pen(p, w):
    pencereler.append({"p": p, "w": w})


def dik(c, w, h, a=0, tip="mobilya"):
    tefris.append({"t": "dik", "c": c, "w": w, "h": h, "a": a, "tip": tip})


def daire(c, r, tip="mobilya"):
    tefris.append({"t": "daire", "c": c, "r": r, "tip": tip})


def cizgi(p, tip="mobilya"):
    tefris.append({"t": "cizgi", "p": p, "tip": tip})


def sandalye(c, a=0):
    dik(c, 420, 420, a)


def masa4(c, w=800, h=800):
    dik(c, w, h)
    x, y = c
    for dx, dy in ((0, h / 2 + 280), (0, -h / 2 - 280), (w / 2 + 280, 0), (-w / 2 - 280, 0)):
        sandalye([x + dx, y + dy])


def masa2(c, w=700, h=700, yon="y"):
    dik(c, w, h)
    x, y = c
    for s in (1, -1):
        sandalye([x, y + s * (h / 2 + 260)] if yon == "y" else [x + s * (w / 2 + 260), y])


def agac(c, r=1800):
    tefris.append({"t": "agac", "c": c, "r": r})


# ------------------------------------------------------------------ tip WC cekirdegi
def cekirdek(kod, O, u, v):
    """7.20 x 4.70 m. O: on-sol kose; u: uzun eksen; v: arka (kirli, dis duvar) yonu."""
    P = lambda a, b: [round(O[0] + a * u[0] + b * v[0]), round(O[1] + a * u[1] + b * v[1])]
    for a, b in (((0, 0), (7200, 0)), ((0, 0), (0, 4700)), ((7200, 0), (7200, 4700)),
                 ((1800, 0), (1800, 4700)), ((5400, 0), (5400, 4700)), ((1800, 1500), (5400, 1500)),
                 ((1800, 2900), (5400, 2900)), ((3600, 1500), (3600, 4400)), ((2700, 2900), (2700, 4400)),
                 ((4500, 2900), (4500, 4400)), ((1800, 4400), (5400, 4400)), ((0, 2200), (1800, 2200)),
                 ((5400, 2200), (7200, 2200))):
        bol([P(*a), P(*b)])
    for ad, a, b in (("ENG.WC", 900, 1500), ("ENG.WC", 6300, 1500), ("KADIN", 2700, 2250), ("ERKEK", 4500, 2250),
                     ("KORİDOR", 3600, 750), ("TEMİZLİK", 900, 3500), ("ÇÖP/TES.", 6300, 3500),
                     ("K", 2250, 3550), ("K", 3150, 3550), ("E", 4050, 3550), ("E", 4950, 3550)):
        mek(ad, kod, P(a, b), kucuk=True)
    # kapilar
    kapi(P(3600, 0), 1000, P(3600, -600), "bosluk")
    kapi(P(1800, 750), 900, P(2300, 750))  # engelli WC disa (koridora) acilir
    kapi(P(5400, 750), 900, P(4900, 750))
    kapi(P(2700, 1500), 900, P(2700, 2000), "bosluk")
    kapi(P(4500, 1500), 900, P(4500, 2000), "bosluk")
    for a in (2250, 3150, 4050, 4950):
        kapi(P(a, 2900), 600, P(a, 2500))
    kapi(P(900, 4850), 900, P(900, 5400))  # personel, sokaktan
    kapi(P(6300, 4850), 900, P(6300, 5400))
    # armatur
    for a in (1250, 5950):
        dik(P(a, 1850), 420, 650, tip="islak")
        dik(P(a + (-850 if a < 3600 else 850), 1700), 500, 450, tip="islak")
        tefris.append({"t": "donme", "c": P(900 if a < 3600 else 6300, 900), "r": 750})
    for a in (2250, 3150, 4050, 4950):
        dik(P(a, 4050), 380, 560, tip="islak")
    for a, b in ((2050, 1900), (2050, 2550), (5150, 1900), (5150, 2550)):
        dik(P(a, b), 450, 480, tip="islak")
    dik(P(500, 4250), 600, 500, tip="islak")
    dik(P(6000, 4200), 700, 500)
    dik(P(6800, 4200), 500, 500)
    tefris.append({"t": "sft", "p": [P(1800, 4400), P(5400, 4400), P(5400, 4700), P(1800, 4700)]})
    etiketler.append({"ad": "WC çekirdeği", "p": P(3600, -950), "kod": kod})


# ------------------------------------------------------------------ A GIRIS (GB, G4)
pav("A", "GİRİŞ", [[-14700, -8400], [-3600, -19700], [-3600, -9200], [-6300, -8400]])
t = (11100 / 15840.0, -11300 / 15840.0)
n = (11300 / 15840.0, 11100 / 15840.0)
m = (-9150, -14050)
q = lambda s, d: [round(m[0] + s * t[0] + d * n[0]), round(m[1] + s * t[1] + d * n[1])]
bol([q(-1300, 150), q(-1300, 2400)], "cam")
bol([q(1300, 150), q(1300, 2400)], "cam")
bol([q(-1300, 2400), q(1300, 2400)], "cam")
bol([[-4900, -8820], q(1300, 2400)], "sanal")
kapi(list(q(0, 150)), 1800, q(0, 1200), "cift")
kapi(list(q(0, 2400)), 1800, q(0, 3200), "cift")
pen(q(-4300, 150), 4600)
pen(q(4100, 150), 4200)
kapi([-3600, -11400], 2000, [-3000, -11400], "bosluk")       # sergiye
kapi([-8950, -8400], 1000, [-8950, -7800])                    # konaklamaya
kapi([-4950, -8800], 1800, [-4800, -8200], "cift")            # avluya
mek("RÜZGÂRLIK", "A1r", q(0, 1300), kucuk=True)
mek("LOBİ", "A1", [-5600, -14600])
mek("BEKLEME", "A2", [-9600, -10300])
dik([-4400, -13900], 700, 3200, tip="mobilya")                 # banko
sandalye([-3950, -13100])
sandalye([-3950, -14700])
dik([-11000, -8980], 7400, 450)                               # duvar boyu bank
for x in (-12400, -9600):
    dik([x, -10900], 2400, 450)
dik([-7600, -10300], 2000, 450, a=-45)
dik([-11000, -12000], 1600, 450, a=-45)

# ------------------------------------------------------------------ B SERGI (guney)
pav("B", "SERGİ", [[-3600, -19700], [8400, -19700], [8400, -10400], [2400, -8400], [-3600, -9200]])
bol([[3000, -19700], [3000, -8600]])
bol([[3000, -14200], [8400, -14200]])
bol([[6900, -17500], [6900, -14200]])
bol([[6900, -17500], [8400, -17500]])
kapi([3000, -17300], 2400, [3600, -17300], "bosluk")
kapi([3000, -12300], 900, [3500, -12300])
kapi([5000, -14200], 900, [5000, -13600])
kapi([6900, -15800], 800, [7400, -15800])
kapi([5700, -19700], 1800, [5700, -19000], "cift")
kapi([-600, -8800], 1800, [-600, -8200], "cift")
pen([-300, -19700], 5400)
pen([4300, -19700], 2000)
pen([-2100, -9000], 2400)
pen([1500, -8520], 1400)
pen([5700, -9500], 2600)
mek("SERGİ", "B1", [-300, -14000])
mek("SATIŞ", "B2", [4700, -16000])
mek("DEPO", "B3", [7650, -15900], kucuk=True)
mek("DANIŞMA", "B4", [5600, -12700])
for c in ([-2000, -16600], [700, -17000], [-1200, -12800], [1600, -12000]):
    dik(c, 1000, 1000, tip="sergi")
cizgi([[-2700, -11200], [-2700, -14400]], tip="sergi")
cizgi([[1900, -15800], [1900, -13600]], tip="sergi")
dik([4900, -15000], 2000, 600)                                # kasa
dik([4800, -18400], 1400, 800)
dik([3350, -15200], 400, 1600)
dik([7650, -17000], 1200, 400)
dik([7650, -14600], 1200, 400)
for c in ([4300, -11300], [7000, -11700]):
    dik(c, 1400, 700)
    sandalye([c[0], c[1] + 600])
    sandalye([c[0], c[1] - 650])
dik([5700, -13650], 2600, 650)                                # 5 kisilik oturma

# ------------------------------------------------------------------ C KAFE (GD, G3)
pav("C", "KAFE", [[8400, -19700], [14700, -13400], [14700, -3500], [5400, -3500], [5400, -9400], [8400, -10400]])
cekirdek("C5", (9700, -10820), (0, 1), (1, 0))
bol([[6600, -7400], [9700, -7400]])                           # mutfak on
bol([[6600, -7400], [6600, -3500]])
bol([[5400, -7000], [6600, -7000]])
bol([[5400, -9400], [9700, -9400]], "sanal")
kapi([8100, -7400], 900, [8100, -6800])                        # bar-mutfak
kapi([6600, -5000], 800, [6000, -5000])                        # mutfak-depo
kapi([5400, -5300], 900, [4800, -5300])                        # servis (depo) -> avlu
kapi([5400, -8200], 1200, [4800, -8200])                       # bar -> avlu
kapi([11550, -16550], 1800, [11000, -16000], "cift")           # G3 terasi
pen([9400, -18700], 2400)
pen([13450, -14650], 2000)
pen([6900, -9900], 2200)
pen([14700, -12100], 1400)
mek("KAFE", "C1", [10600, -13200])
mek("BAR", "C2", [7900, -8500])
mek("MUTFAK", "C3", [8150, -5600])
mek("DEPO", "C4", [6000, -5300], kucuk=True)
dik([7800, -7850], 3000, 600)                                  # bar tezgahi
for x in (6900, 7700, 8500, 9300):
    daire([x, -8500], 200)
dik([8150, -3950], 3000, 600, tip="islak")                     # mutfak tezgahi
dik([9350, -5600], 600, 2600, tip="islak")
dik([6000, -3950], 1100, 400)
masa4([10300, -12400])
masa4([12650, -12300])
masa4([10200, -14900])
masa2([12450, -14600], yon="x")
masa2([9500, -17200], yon="x")

# ------------------------------------------------------------------ D COCUK (dogu)
pav("D", "ÇOCUK", [[5400, -3500], [14700, -3500], [14700, 11100], [5400, 11100]])
cekirdek("D4", (9700, -3380), (0, 1), (1, 0))
bol([[5400, 3200], [9700, 3200]])
bol([[9700, 3820], [9700, 5000]])
bol([[9700, 5000], [14700, 5000]])
bol([[5400, 5000], [9700, 5000]], "cam")
kapi([8600, 3200], 900, [8600, 3800])                           # veli -> hol
kapi([9700, 4410], 800, [10300, 4410])                          # malzeme
kapi([7550, 5000], 1800, [7550, 5600], "bosluk")                # atolye
kapi([5400, 4100], 1800, [4800, 4100], "cift")                  # avlu/gecit -> hol
kapi([10200, 11100], 1800, [10200, 11700], "cift")              # parka
pen([7000, 11100], 2400)
pen([13000, 11100], 2400)
pen([14700, 8000], 3000)
pen([5400, 8000], 3200)
pen([5400, -500], 3600)
mek("VELİ BEKLEME", "D3", [7500, 200])
mek("HOL", "Dh", [6600, 4100], kucuk=True)
mek("MALZEME", "D2", [12200, 4410], kucuk=True)
mek("ÇOCUK ATÖLYESİ", "D1", [10000, 8100])
for c in ([7300, 6900], [7300, 9400], [10500, 6900], [10500, 9400]):
    dik(c, 1600, 800)
    for dx in (-450, 450):
        for dy in (-620, 620):
            dik([c[0] + dx, c[1] + dy], 340, 340)
dik([13300, 8300], 1200, 600)
dik([14200, 6600], 400, 2400)
dik([7600, 3480], 1800, 450, tip="islak")                       # cocuk lavabolari
dik([7600, -3080], 3600, 450)                                   # bank
dik([5950, -400], 450, 4800)
dik([8300, -1300], 2000, 800)
dik([8300, 1500], 2000, 800)

# ------------------------------------------------------------------ E YETISKIN (kuzey)
pav("E", "YETİŞKİN", [[-6300, 4400], [-2100, 3400], [1800, 4400], [1800, 19700], [-6300, 19700]])
cekirdek("E3", (1500, 14700), (-1, 0), (0, 1))
bol([[-1800, 9500], [-1800, 14700]])
bol([[-1800, 9500], [1800, 9500]])
bol([[-1800, 11000], [1800, 11000]])
kapi([-1800, 10250], 800, [-2400, 10250])                       # malzeme
kapi([1800, 12800], 1200, [2400, 12800])                        # depo -> gecit (servis)
kapi([-3300, 3690], 1800, [-3400, 3000], "cift")                # avlu
kapi([1800, 6500], 1200, [2400, 6500])                          # gecit
pen([-5300, 4140], 1600)
pen([-150, 3900], 2800)
pen([1800, 8000], 1600)
mek("YETİŞKİN ATÖLYESİ", "E1", [-3700, 9000])
mek("MALZEME", "E2", [0, 10250], kucuk=True)
mek("DEPO", "E4", [0, 12850])
for c in ([-4000, 6300], [-4000, 9000], [-4000, 11700], [-150, 6800]):
    dik(c, 2400, 1000, tip="tezgah")
    for dx in (-600, 600):
        for dy in (-800, 800):
            daire([c[0] + dx, c[1] + dy], 190)
dik([-5850, 13000], 400, 2600)
dik([-150, 8900], 1400, 600)
dik([0, 12850], 3000, 450)
dik([1150, 12850], 450, 3000)

# ------------------------------------------------------------------ F KONAKLAMA (bati, G1)
pav("F", "KONAKLAMA", [[-14700, -8400], [-6300, -8400], [-6300, 19700], [-10700, 19700], [-14700, 15700]])
cekirdek("F5", (-9700, -1080), (0, -1), (-1, 0))
oda_y = [-1080 + 3336 * k for k in range(6)]
bol([[-9300, -1080], [-9300, oda_y[-1]]])
bol([[-9700, -1080], [-9300, -1080]])
bol([[-9300, oda_y[-1]], [-7800, oda_y[-1]]], "sanal")
for y in oda_y[1:]:
    bol([[-14700, y], [-9300, y]])
bol([[-8200, -8400], [-8200, -3300]])
bol([[-8200, -3300], [-6300, -3300]])
bol([[-7800, -180], [-7800, oda_y[-1]]])
dus_y = [-180, 1820, 3820, 5820, 7820]
for y in dus_y + [12020]:
    bol([[-7800, y], [-6300, y]])
bol([[-7800, oda_y[-1]], [-6300, oda_y[-1]]])
for i in range(5):
    y0, y1 = oda_y[i], oda_y[i + 1]
    kapi([-9300, y0 + 700], 900, [-9900, y0 + 700])
    pen([-14700, (y0 + y1) / 2], 1500)
    mek(f"ODA {i + 1}", "F1", [-11700, (y0 + y1) / 2])
    for yy in (y0 + 630, y1 - 630):
        dik([-13350, yy], 2000, 900, tip="ranza")
    dik([-9900, (y0 + y1) / 2], 500, 1600)
for i in range(4):
    kapi([-7800, dus_y[i] + 1000], 700, [-8300, dus_y[i] + 1000])
    mek("DUŞ" if i else "E.DUŞ", "F3", [-7050, dus_y[i] + 1000], kucuk=True)
    dik([-6850, dus_y[i] + 1000], 800, 800, tip="islak")
kapi([-7800, 9900], 900, [-8300, 9900])
kapi([-7800, 13800], 900, [-8300, 13800])
kapi([-8200, -5800], 900, [-8800, -5800])                       # teknik (koridordan)
kapi([-6300, -1700], 1200, [-5700, -1700])                      # avlu
kapi([-12700, 17700], 1200, [-12100, 17100], "cift")            # G1
pen([-8500, 19700], 2600)
pen([-11300, 19100], 1200)
mek("TEKNİK", "A3", [-7250, -5800], kucuk=True)
mek("ÇAMAŞIR", "F4", [-7050, 9900], kucuk=True)
mek("DOLAP", "Fd", [-7050, 13800], kucuk=True)
mek("KORİDOR", "Fk", [-8550, 6000], kucuk=True)
mek("SALON + MUTFAK", "F2", [-9700, 17600])
dik([-6800, 9900], 600, 1800, tip="islak")
dik([-7000, 17000], 600, 2600, tip="islak")
masa4([-9300, 18200], 1200, 800)
dik([-12000, 16400], 2000, 800)

# ------------------------------------------------------------------ dis mekan
acik = {
    "avlu": [[-6300, -8400], [-3600, -9200], [2400, -8400], [5400, -9400], [5400, 11100], [1800, 11100],
             [1800, 4400], [-2100, 3400], [-6300, 4400]],
    "gecit": [[1800, 11100], [5400, 11100], [5400, 19700], [1800, 19700]],
    "park": [[5700, 11400], [14400, 11400], [14400, 16200], [11200, 19400], [5700, 19400]],
    "galeri": [
        [[-3600, -9200], [2400, -8400], [5400, -9400], [5400, -7000], [2400, -6000], [-3600, -6800], [-3600, -9200]],
        [[-6300, -8400], [-3900, -8400], [-3900, 3800], [-6300, 4400]],
    ],
}
for c in ([-1400, -2200], [2600, 900], [-2600, 1500]):
    agac(c, 1300)
agac([-12500, -14700], 1900)
agac([-7300, -18200], 1700)
agac([7600, 17800], 1500)
agac([13300, 12600], 1300)
agac([3600, 17500], 1100)
dik([0, -4500], 3600, 500)
dik([-3000, -1000], 500, 2400)
daire([8200, 15200], 1300, tip="oyun")
dik([12000, 13600], 3000, 800, a=30, tip="oyun")
dik([10500, 17700], 3200, 1400, tip="oyun")
masa2([11800, -18450], yon="x")
masa2([13700, -16400], yon="x")
dik([-11000, -16900], 2400, 500, a=45)

kotlar = [
    {"p": [-7000, -12000], "z": "±0.00", "tip": "ic"},
    {"p": [2000, -3000], "z": "-0.05", "tip": "dis"},
    {"p": [-11300, -18000], "z": "-0.15", "tip": "dis"},
    {"p": [9500, 13000], "z": "-0.10", "tip": "dis"},
    {"p": [3600, 14800], "z": "-0.10", "tip": "dis"},
]

model = json.load(open(MP, encoding="utf-8"))
model["yerlesim"] = {
    "surum": "v1",
    "not": "mm, yerel koordinat; duvar: dis 300, pavyon derzi 240, bolme 100, cam bolme ince",
    "dis_duvar": 300, "derz": 240,
    "pavyonlar": pavyonlar, "bolmeler": bolmeler, "mekanlar": mekanlar, "kapilar": kapilar,
    "pencereler": pencereler, "tefris": tefris, "etiketler": etiketler, "acik": acik, "kotlar": kotlar,
}
json.dump(model, open(MP, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("pavyon", len(pavyonlar), "bolme", len(bolmeler), "mekan", len(mekanlar), "kapi", len(kapilar),
      "pencere", len(pencereler), "tefris", len(tefris))
