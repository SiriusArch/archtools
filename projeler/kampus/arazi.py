"""kampus: arazi hazirligi ve giris (erisim) analizi.

Kullanim: python3 arazi.py
Girdi : kaynak/arazi_yuzler.json (kullanicinin SketchUp dosyasindan, dunya koordinati mm)
Cikti : kaynak/arazi_yerel.json  (parsel 30x40, yollar, binalar, sokak akslari; yerel koordinat mm)
        model.json -> "arazi" bolumu (parsel, donusum, girisler)

Yerel koordinat: orijin yesil alanin merkezi; +y yesil alanin uzun kenari (kabaca kuzey),
+x kisa kenar (dogu). Dunya = dondur(yerel, -ACI) + merkez.

Giris analizi:
  1. Yol poligonlarinin orta cizgisi (iskelet) -> sokak agi grafi.
  2. Talep: cevre binalarin brut alani (taban x kat sayisi) en yakin sokak dugumune;
     ayrica agin model sinirindaki uclari (sehirden gelen akis).
  3. Parsel cevresinde her 1 m'de aday giris; her talep noktasindan aga gore yurume mesafesi.
  4. Agirlikli 4-medyan (greedy + takas): toplam yurume mesafesini en aza indiren 4 giris.
     Girisler arasi en az 12 m.
"""
import json
import math
import os

import networkx as nx
import numpy as np
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box, mapping
from shapely.ops import unary_union
from skimage.draw import polygon as dpoly
from skimage.morphology import skeletonize

KOK = os.path.dirname(os.path.abspath(__file__))
V = json.load(open(os.path.join(KOK, "kaynak", "arazi_yuzler.json"), encoding="utf-8"))["yuzler"]
PARSEL_W, PARSEL_H = 30000, 40000
R = 500  # iskelet cozunurlugu (mm)
KAT_H = 3200

yesil_d = [f for f in V if f["m"] == "Yesil_Alan"][0]["o"]
CX = sum(p[0] for p in yesil_d) / 4
CY = sum(p[1] for p in yesil_d) / 4
# uzun kenar yonu -> +y
uz = max(((yesil_d[i], yesil_d[(i + 1) % 4]) for i in range(4)),
         key=lambda e: math.dist(e[0][:2], e[1][:2]))
dx, dy = uz[1][0] - uz[0][0], uz[1][1] - uz[0][1]
if dy < 0:
    dx, dy = -dx, -dy
ACI = math.degrees(math.atan2(dx, dy))  # yerel = dondur(dunya - merkez, +ACI)


def T(g):
    return affinity.rotate(affinity.translate(g, -CX, -CY), ACI, origin=(0, 0))


def yerel_pt(x, y):
    return T(Point(x, y)).coords[0]


def dunya_pt(x, y):
    p = affinity.rotate(Point(x, y), -ACI, origin=(0, 0))
    return (p.x + CX, p.y + CY)


yol = T(unary_union([Polygon([p[:2] for p in f["o"]]).buffer(1) for f in V
                     if f["m"] == "Yollar" and len(f["o"]) >= 3]).buffer(-1))
binalar = []
for f in V:
    if f["m"] == "Binalar" and len(f["o"]) >= 3 and all(abs(p[2]) < 1 for p in f["o"]):
        pg = Polygon([p[:2] for p in f["o"]]).buffer(0)
        if pg.area < 2e6:
            continue
        xy = [tuple(p[:2]) for p in f["o"]]
        h = max((max(p[2] for p in g["o"]) for g in V if g["m"] == "Binalar"
                 and any(tuple(q[:2]) in xy for q in g["o"])), default=3500)
        binalar.append({"poly": T(pg), "h": h})
bina_birlesik = unary_union([b["poly"] for b in binalar])
yesil = T(Polygon([p[:2] for p in yesil_d]))
parsel = box(-PARSEL_W / 2, -PARSEL_H / 2, PARSEL_W / 2, PARSEL_H / 2)

# ---------------- sokak agi (iskelet)
X0 = Y0 = -120000
N = 480
M = np.zeros((N, N), bool)
for p in getattr(yol, "geoms", [yol]):
    rr, cc = dpoly((np.array(p.exterior.xy[1]) - Y0) / R, (np.array(p.exterior.xy[0]) - X0) / R, M.shape)
    M[rr, cc] = True
    for h in p.interiors:
        rr, cc = dpoly((np.array(h.xy[1]) - Y0) / R, (np.array(h.xy[0]) - X0) / R, M.shape)
        M[rr, cc] = False
SK = skeletonize(M)
G = nx.Graph()
iy, ix = np.nonzero(SK)
dug = set(zip(iy.tolist(), ix.tolist()))
for (r, c) in dug:
    for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1)):
        q = (r + dr, c + dc)
        if q in dug:
            G.add_edge((r, c), q, w=R * math.hypot(dr, dc))
G = G.subgraph(max(nx.connected_components(G), key=len)).copy()
xy = {n: (n[1] * R + X0 + R / 2, n[0] * R + Y0 + R / 2) for n in G.nodes}
nodes = list(G.nodes)
NA = np.array([xy[n] for n in nodes])


def en_yakin(x, y, k=1):
    d = np.hypot(NA[:, 0] - x, NA[:, 1] - y)
    i = np.argsort(d)[:k]
    return [(nodes[j], d[j]) for j in i]


# ---------------- talep
talep = []  # (dugum, agirlik, ad)
for i, b in enumerate(binalar):
    c = b["poly"].centroid
    if c.distance(parsel) > 110000:
        continue
    kat = max(1, round(b["h"] / KAT_H))
    # bina cephesine en yakin sokak dugumu
    sinir = b["poly"].exterior
    d = [sinir.distance(Point(p)) for p in NA]
    j = int(np.argmin(d))
    talep.append((nodes[j], b["poly"].area / 1e6 * kat, f"bina{i}"))
uclar = [n for n in G.nodes if G.degree(n) == 1]
top_bina = sum(t[1] for t in talep)
for n in uclar:
    x, y = xy[n]
    if max(abs(x), abs(y)) > 60000:  # modelin disina uzanan sokak uclari = sehirden gelen akis
        talep.append((n, top_bina * 0.08, "sehir"))

# ---------------- aday girisler (parsel cevresi her 1 m)
cevre = parsel.exterior
L = cevre.length
adaylar = [cevre.interpolate(s) for s in np.arange(0, L, 1000)]
GG = G.copy()
for k, p in enumerate(adaylar):
    for n, d in en_yakin(p.x, p.y, 6):
        if d < 9000 and not LineString([p.coords[0], xy[n]]).crosses(bina_birlesik):
            GG.add_edge(("A", k), n, w=d)
gecerli = [k for k in range(len(adaylar)) if ("A", k) in GG]
D = np.full((len(talep), len(adaylar)), np.inf)
for k in gecerli:
    dist = nx.single_source_dijkstra_path_length(GG, ("A", k), weight="w")
    for t, (n, w, _) in enumerate(talep):
        D[t, k] = dist.get(n, np.inf)
W = np.array([t[1] for t in talep])


def maliyet(sec):
    return float((W * D[:, sec].min(axis=1)).sum())


def ayrik(sec, k, en_az=12000):
    p = adaylar[k]
    return all(cevre.project(p) is not None and
               min(abs(cevre.project(p) - cevre.project(adaylar[s])),
                   L - abs(cevre.project(p) - cevre.project(adaylar[s]))) >= en_az for s in sec)


sec = []
for _ in range(4):
    en = min((k for k in gecerli if k not in sec and ayrik(sec, k)), key=lambda k: maliyet(sec + [k]))
    sec.append(en)
iyi = True
while iyi:
    iyi = False
    for i in range(4):
        for k in gecerli:
            diger = sec[:i] + sec[i + 1:]
            if k in sec or not ayrik(diger, k):
                continue
            if maliyet(diger + [k]) < maliyet(sec) - 1:
                sec = diger + [k]
                iyi = True
pay = D[:, sec].argmin(axis=1)
toplam = W.sum()


def kenar_ad(p):
    x, y = p.x, p.y
    if abs(y - PARSEL_H / 2) < 1:
        return "kuzey"
    if abs(y + PARSEL_H / 2) < 1:
        return "güney"
    if abs(x - PARSEL_W / 2) < 1:
        return "doğu"
    return "batı"


girisler = []
for i, k in enumerate(sec):
    p = adaylar[k]
    n_yakin = min((n for n in GG.neighbors(("A", k)) if n != ("A", k)), key=lambda n: GG[("A", k)][n]["w"])
    girisler.append({"x": round(p.x), "y": round(p.y), "kenar": kenar_ad(p),
                     "pay": round(float(W[pay == i].sum() / toplam), 3),
                     "sokak_dugum": [round(v) for v in xy[n_yakin]]})
girisler.sort(key=lambda g: -g["pay"])
# parsele komsu sokak akslari (iskeletin parsel kenarlarina paralel kollari, medyan)
SK_P = np.array([xy[n] for n in G.nodes])
def _med(sec, i):
    return float(np.median(SK_P[sec][:, i]))
AKS = {
    "bati": _med((SK_P[:, 0] < -PARSEL_W / 2) & (SK_P[:, 0] > -PARSEL_W / 2 - 10000) & (abs(SK_P[:, 1]) < 15000), 0),
    "dogu": _med((SK_P[:, 0] > PARSEL_W / 2) & (SK_P[:, 0] < PARSEL_W / 2 + 10000) & (abs(SK_P[:, 1]) < 15000), 0),
    "kuzey": _med((SK_P[:, 1] > PARSEL_H / 2) & (SK_P[:, 1] < PARSEL_H / 2 + 10000) & (abs(SK_P[:, 0]) < 10000), 1),
    "guney": _med((SK_P[:, 1] < -PARSEL_H / 2) & (SK_P[:, 1] > -PARSEL_H / 2 - 10000) & (abs(SK_P[:, 0]) < 10000), 1),
}
# kose yakinindaki girisi koseye oturt (iki sokak aksinin kesistigi nokta); yonu kosegen
for g in girisler:
    kx, ky = math.copysign(PARSEL_W / 2, g["x"]), math.copysign(PARSEL_H / 2, g["y"])
    if math.hypot(g["x"] - kx, g["y"] - ky) <= 3000:
        g["analiz_xy"] = [g["x"], g["y"]]
        g["x"], g["y"] = round(kx), round(ky)
        g["kose"] = ("K" if ky > 0 else "G") + ("D" if kx > 0 else "B")
        ix = AKS["dogu"] if kx > 0 else AKS["bati"]
        iy = AKS["kuzey"] if ky > 0 else AKS["guney"]
        d = math.hypot(ix - kx, iy - ky)
        g["kavsak"] = [round(ix), round(iy)]
        g["yon"] = [round((ix - kx) / d, 4), round((iy - ky) / d, 4)]  # giristen kavsak merkezine
for i, g in enumerate(girisler):
    g["ad"] = "G" + str(i + 1)

# Kullanici duzeltmesi (03.12.2026): sahadaki gercek akis G4 > G3 > G2 > G1.
# Model tahmini (cevre bina alani) tersini veriyordu; kademe kullanici bilgisine gore.
KULLANICI_SIRA = ["GB", "GD", "KD", "KB"]
PAH = {1: 6000, 2: 4500, 3: 3500, 4: 2500}  # kademeye gore kose giris agzi (pah) mm
for g in girisler:
    g["kademe"] = KULLANICI_SIRA.index(g["kose"]) + 1
    g["pah_mm"] = PAH[g["kademe"]]
    g["model_pay"] = g.pop("pay")
g_sirali = sorted(girisler, key=lambda g: g["kademe"])

# talep cizgileri (her talep noktasindan secilen girise en kisa yol) -> cizim icin
yollar_akis = []
for t, (n, w, ad) in enumerate(talep):
    k = sec[pay[t]]
    try:
        pth = nx.shortest_path(GG, n, ("A", k), weight="w")
    except nx.NetworkXNoPath:
        continue
    yollar_akis.append({"w": w, "giris": int(pay[t]), "p": [xy[q] if q[0] != "A" else adaylar[k].coords[0]
                                                           for q in pth][::3] + [adaylar[k].coords[0]]})

# akis yogunlugu: kenar basina gecen talep
yogun = {}
for t, (n, w, ad) in enumerate(talep):
    k = sec[pay[t]]
    try:
        pth = nx.shortest_path(GG, n, ("A", k), weight="w")
    except nx.NetworkXNoPath:
        continue
    for q in pth:
        if q[0] != "A":
            yogun[q] = yogun.get(q, 0) + w


def geo(g):
    return mapping(g)


out = {
    "not": "yerel koordinat mm; orijin eski yesil alan merkezi; +y uzun kenar",
    "donusum": {"merkez_dunya": [CX, CY], "aci_derece": ACI,
                "aciklama": "yerel = dondur(dunya - merkez, +aci); dunya = dondur(yerel, -aci) + merkez"},
    "parsel": list(parsel.exterior.coords),
    "eski_yesil": list(yesil.exterior.coords),
    "yollar": geo(yol),
    "binalar": [{"poly": list(b["poly"].exterior.coords), "h": b["h"]} for b in binalar],
    "iskelet": [[xy[a], xy[b]] for a, b in G.edges],
    "yogunluk": [[xy[n][0], xy[n][1], v] for n, v in yogun.items()],
    "talep": [{"xy": xy[n], "w": w, "ad": ad} for n, w, ad in talep],
    "akis": yollar_akis,
    "girisler": girisler,
    "akslar": AKS,
}
json.dump(out, open(os.path.join(KOK, "kaynak", "arazi_yerel.json"), "w", encoding="utf-8"))

mp = os.path.join(KOK, "model.json")
model = json.load(open(mp, encoding="utf-8")) if os.path.exists(mp) else {"proje": "kampus"}
model["arazi"] = {
    "parsel_mm": [PARSEL_W, PARSEL_H],
    "parsel": [[round(x), round(y)] for x, y in list(parsel.exterior.coords)[:-1]],
    "eski_yesil_m2": round(yesil.area / 1e6, 1),
    "donusum": out["donusum"],
    "girisler": g_sirali,
    "giris_kademe_kaynagi": "kullanıcı (saha bilgisi): G4 > G3 > G2 > G1; model_pay = yapı alanına dayalı model tahmini",
    "sokak_akslari": {k: round(v) for k, v in AKS.items()},
    "analiz": "kaynak/arazi_yerel.json (arazi.py)",
}
json.dump(model, open(mp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("aci", round(ACI, 3), "eski yesil", round(yesil.area / 1e6, 1), "m2  bina", len(binalar),
      "talep", len(talep), "dugum", G.number_of_nodes())
for g in girisler:
    print(g)
