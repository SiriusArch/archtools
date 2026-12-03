"""program.json -> ihtiyac programi paftalari (A3 yatay, PDF + PNG).

Kullanim: python3 uret_program.py [surum]
"""
import json
import math
import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.backends.backend_pdf import PdfPages
from matplotlib.patches import Circle, FancyArrowPatch, Polygon, Rectangle

KOK = os.path.dirname(os.path.abspath(__file__))
P = json.load(open(os.path.join(KOK, "program.json"), encoding="utf-8"))
SURUM = sys.argv[1] if len(sys.argv) > 1 else "v1"
CIKTI = os.path.join(KOK, "cikti", SURUM)
os.makedirs(CIKTI, exist_ok=True)
PT = 72 / 25.4
f = lambda mm: mm / 0.72 * PT
plt.rcParams["font.family"] = "DejaVu Sans"
plt.rcParams["pdf.fonttype"] = 42
plt.rcParams["hatch.linewidth"] = 0.3
SIYAH, KOYU, GRI, ACIK = "#000000", "#4a4a4a", "#8c8c8c", "#d9d9d9"
TARIH = "03.12.2026"
PAVYON_TON = {"A": "#1a1a1a", "B": "#4d4d4d", "C": "#737373", "D": "#999999", "E": "#b3b3b3", "F": "#cccccc"}

net = sum(b["net"] for b in P["birimler"])
brut = round(net * P["brut_katsayi"])
acik = {a["ad"]: a["m2"] for a in P["acik_alanlar"]}
park = acik["Çocuk parkı"]
kor = acik["Birimler arası koridorlar (açık / kapalı)"]
peyzaj = P["arazi_m2"] - brut - kor - park


def pafta(cizim, no):
    fig = plt.figure(figsize=(420 / 25.4, 297 / 25.4))
    kg = fig.add_axes([0, 0, 1, 1])
    kg.set_xlim(0, 420)
    kg.set_ylim(0, 297)
    kg.axis("off")
    kg.add_patch(Rectangle((10, 10), 400, 277, fill=False, lw=0.5 * PT))
    x0, y0, w, h = 290, 10, 120, 30
    kg.add_patch(Rectangle((x0, y0), w, h, fill=False, lw=0.35 * PT))
    for yy in (y0 + 10, y0 + 20):
        kg.plot([x0, x0 + w], [yy, yy], color=SIYAH, lw=0.13 * PT)
    kg.plot([x0 + 60, x0 + 60], [y0, y0 + 10], color=SIYAH, lw=0.13 * PT)
    for x, y, e, d, k in ((x0, y0 + 20, "PROJE", P["proje"].upper(), True), (x0, y0 + 10, "ÇİZİM", cizim, True),
                          (x0, y0, "PAFTA NO", no, False), (x0 + 60, y0, "TARİH / SÜRÜM", f"{TARIH} · {SURUM}", False)):
        kg.text(x + 2, y + 6.6, e, fontsize=f(1.6), color=GRI, va="bottom")
        kg.text(x + 2, y + 1.8, d, fontsize=f(2.6), va="bottom", fontweight="bold" if k else "normal")
    return fig, kg


def baslik(kg, x, y, s, alt=None):
    kg.text(x, y, s, fontsize=f(4.2), fontweight="bold", va="bottom")
    kg.plot([x, x + 60], [y - 1.6, y - 1.6], color=SIYAH, lw=0.35 * PT)
    if alt:
        kg.text(x, y - 6, alt, fontsize=f(2.3), color=GRI, va="bottom")


# ------------------------------------------------------------------ pafta 1: tablo + arazi
def pafta1():
    fig, kg = pafta("İHTİYAÇ PROGRAMI", "P-00")
    baslik(kg, 20, 272, "İHTİYAÇ PROGRAMI",
           f"{P['arazi_m2']} m² arazi · {P['kat']} · modül {P['modul']['yapi_m']:.2f} m")
    # tablo
    x = [20, 30, 82, 128, 186, 200]
    y = 256
    bas = ["KOD", "BİRİM", "KULLANICI", "ÖLÇÜT", "NET m²", ""]
    for xx, b in zip(x, bas):
        kg.text(xx, y, b, fontsize=f(2.0), color=GRI, va="bottom", ha="right" if b == "NET m²" else "left")
    kg.plot([20, 262], [y - 1.2, y - 1.2], color=SIYAH, lw=0.25 * PT)
    y -= 5.2
    onceki = None
    alt = 0
    satirlar = P["birimler"]
    for i, b in enumerate(satirlar):
        pv = b["pavyon"]
        if pv != onceki:
            if onceki is not None:
                kg.text(186, y + 0.6, f"{alt:.0f}", fontsize=f(2.3), ha="right", va="bottom", fontweight="bold")
                kg.plot([172, 186], [y + 4.4, y + 4.4], color=GRI, lw=0.13 * PT)
                y -= 5.0
            kg.add_patch(Rectangle((20, y + 0.4), 3.2, 3.2, facecolor=PAVYON_TON[pv[0]], edgecolor="none"))
            kg.text(25, y + 0.5, pv.upper(), fontsize=f(2.4), fontweight="bold", va="bottom")
            y -= 4.6
            onceki, alt = pv, 0
        kg.text(x[0], y, b["kod"], fontsize=f(2.2), color=GRI, va="bottom")
        kg.text(x[1], y, b["ad"], fontsize=f(2.3), va="bottom")
        kg.text(x[2], y, b["kisi"], fontsize=f(2.0), va="bottom", color=KOYU)
        kg.text(x[3], y, b["olcut"][:34], fontsize=f(1.9), va="bottom", color=KOYU)
        kg.text(x[4], y, f"{b['net']:.0f}", fontsize=f(2.3), va="bottom", ha="right")
        # alan cubugu
        kg.add_patch(Rectangle((190, y + 0.5), b["net"] * 0.5, 2.4, facecolor=PAVYON_TON[pv[0]], edgecolor="none"))
        alt += b["net"]
        y -= 4.1
    kg.text(186, y + 0.6, f"{alt:.0f}", fontsize=f(2.3), ha="right", va="bottom", fontweight="bold")
    kg.plot([172, 186], [y + 4.4, y + 4.4], color=GRI, lw=0.13 * PT)
    y -= 6
    kg.plot([20, 262], [y + 4.6, y + 4.6], color=SIYAH, lw=0.35 * PT)
    for etiket, deger, kal in (("Toplam net alan", f"{net} m²", True),
                               (f"Duvar ve iç dolaşım (+%{round((P['brut_katsayi'] - 1) * 100)})", f"{brut - net} m²", False),
                               ("Toplam brüt kapalı alan (tek kat)", f"{brut} m²", True)):
        kg.text(30, y, etiket, fontsize=f(2.5), va="bottom", fontweight="bold" if kal else "normal")
        kg.text(186, y, deger, fontsize=f(2.5), va="bottom", ha="right", fontweight="bold" if kal else "normal")
        y -= 4.8

    # --- arazi dagilimi
    ax0, ay0 = 285, 250
    kg.text(ax0, ay0 + 8, "ARAZİ KULLANIMI", fontsize=f(3.2), fontweight="bold", va="bottom")
    kg.plot([ax0, ax0 + 115], [ay0 + 6.4, ay0 + 6.4], color=SIYAH, lw=0.35 * PT)
    parcalar = [("Yapılar (brüt)", brut, SIYAH, None), ("Birimler arası koridorlar", kor, "#8c8c8c", None),
                ("Çocuk parkı", park, "white", "////"), ("Peyzaj, avlu, teraslar", peyzaj, "white", "..")]
    # 1200 m2 = 34.64 m kare; kucuk kare grafik: 10x10 hucre, her hucre 12 m2
    hucre = P["arazi_m2"] / 100
    sira = []
    for ad, m2, renk, desen in parcalar:
        sira += [(renk, desen)] * round(m2 / hucre)
    sira = (sira + [("white", "..")] * 100)[:100]
    for i, (renk, desen) in enumerate(sira):
        cx, cy = ax0 + (i % 10) * 5.6, ay0 - 4 - (i // 10) * 5.6
        kg.add_patch(Rectangle((cx, cy), 5, 5, facecolor=renk, edgecolor=SIYAH if renk == "white" else "none",
                               lw=0.13 * PT, hatch=desen))
    ly = ay0 - 2
    for ad, m2, renk, desen in parcalar:
        kg.add_patch(Rectangle((ax0 + 62, ly - 0.2), 4, 3, facecolor=renk, edgecolor=SIYAH, lw=0.13 * PT, hatch=desen))
        kg.text(ax0 + 68, ly, ad, fontsize=f(2.3), va="bottom")
        kg.text(ax0 + 68, ly - 4, f"{m2} m² · %{m2 / P['arazi_m2'] * 100:.0f}", fontsize=f(2.1), va="bottom", color=GRI)
        ly -= 11
    kg.text(ax0, ay0 - 63, "1 kare = 12 m²", fontsize=f(1.9), color=GRI, va="bottom")
    taks = brut / P["arazi_m2"]
    kg.text(ax0, ay0 - 72, f"Taban alanı oranı (TAKS) ≈ {taks:.2f}", fontsize=f(2.6), fontweight="bold", va="bottom")
    kg.text(ax0, ay0 - 77, "Tek kat olduğu için emsal (KAKS) de ≈ " + f"{taks:.2f}", fontsize=f(2.2), va="bottom")

    # --- acik alanlar ve ilkeler
    ix, iy = 285, 150
    kg.text(ix, iy, "AÇIK ALANLAR", fontsize=f(3.2), fontweight="bold", va="bottom")
    kg.plot([ix, ix + 115], [iy - 1.6, iy - 1.6], color=SIYAH, lw=0.35 * PT)
    iy -= 7
    for a in P["acik_alanlar"]:
        m2 = a["m2"] if a["m2"] is not None else peyzaj
        kg.text(ix, iy, a["ad"], fontsize=f(2.3), va="bottom", fontweight="bold")
        kg.text(ix + 115, iy, f"{m2} m²", fontsize=f(2.3), va="bottom", ha="right")
        kg.text(ix, iy - 4, a["olcut"], fontsize=f(1.9), va="bottom", color=KOYU)
        iy -= 10
    iy -= 2
    kg.text(ix, iy, "TASARIM İLKELERİ", fontsize=f(3.2), fontweight="bold", va="bottom")
    kg.plot([ix, ix + 115], [iy - 1.6, iy - 1.6], color=SIYAH, lw=0.35 * PT)
    iy -= 7
    for s in ["Altı pavyon, tek kat; aralarında 2.40 m'lik açık/kapalı geçitler.",
              "Pavyonlar 105°–150° geniş açılarla kırılır; dar köşe yok.",
              "3.60 m yapı modülü, 0.60 m iç bölme modülü; prefabrik uygun.",
              "Kapı net 90 cm, koridor ≥1.50 m, eşiksiz giriş (TS 9111).",
              "Gürültülü (kafe, çocuk) ve sessiz (konaklama) birimler ayrı uçlarda.",
              "Her WC çekirdeğinde temiz ve kirli hat ayrı (bkz. P-00b)."]:
        kg.text(ix, iy, "—  " + s, fontsize=f(2.0), va="bottom")
        iy -= 4.6
    return fig


# ------------------------------------------------------------------ pafta 2: WC cekirdegi + iliski semasi
def wc_cekirdegi(kg, X, Y, s=75):
    """7.20 x 4.70 m tip cekirdek, 1/75."""
    k = 1000 / s  # mm kagit / m
    def r(x, y, w, h, **kw):
        kg.add_patch(Rectangle((X + x * k, Y + y * k), w * k, h * k, **kw))
    temiz = dict(facecolor="white", edgecolor=SIYAH, lw=0.25 * PT)
    kirli = dict(facecolor="#e6e6e6", edgecolor=SIYAH, lw=0.25 * PT, hatch="////")
    # odalar (y=0 kamusal on taraf)
    odalar = [
        (0, 0, 1.8, 2.2, temiz, "ENGELLİ\nWC", 3.96), (5.4, 0, 1.8, 2.2, temiz, "ENGELLİ\nWC", 3.96),
        (1.8, 0, 3.6, 1.5, temiz, "TEMİZ KORİDOR", 5.40),
        (1.8, 1.5, 1.8, 1.4, temiz, "KADIN\nLAVABO", 2.52), (3.6, 1.5, 1.8, 1.4, temiz, "ERKEK\nLAVABO", 2.52),
        (1.8, 2.9, 0.9, 1.5, temiz, "", 1.35), (2.7, 2.9, 0.9, 1.5, temiz, "", 1.35),
        (3.6, 2.9, 0.9, 1.5, temiz, "", 1.35), (4.5, 2.9, 0.9, 1.5, temiz, "", 1.35),
        (1.8, 4.4, 3.6, 0.3, kirli, "", 1.08),
        (0, 2.2, 1.8, 2.5, kirli, "TEMİZLİK\n+ SERVİS", 4.5), (5.4, 2.2, 1.8, 2.5, kirli, "ÇÖP\nTESİSAT", 4.5),
    ]
    for x, y, w, h, st, ad, m2 in odalar:
        r(x, y, w, h, **st)
        if ad:
            kg.text(X + (x + w / 2) * k, Y + (y + h / 2) * k + 1.2, ad, fontsize=f(1.9), ha="center", va="center",
                    fontweight="bold", linespacing=1.1,
                    bbox=dict(facecolor="white", edgecolor="none", pad=0.4) if st is kirli else None)
            kg.text(X + (x + w / 2) * k, Y + (y + h / 2) * k - 3.0, f"{m2:.2f} m²", fontsize=f(1.6), ha="center",
                    va="center", color=KOYU,
                    bbox=dict(facecolor="white", edgecolor="none", pad=0.3) if st is kirli else None)
    # kabin etiketleri
    for i, (x, t) in enumerate(((1.8, "K"), (2.7, "K"), (3.6, "E"), (4.5, "E"))):
        kg.text(X + (x + 0.45) * k, Y + 3.9 * k, t, fontsize=f(2.2), ha="center", fontweight="bold")
        # klozet
        kg.add_patch(Rectangle((X + (x + 0.27) * k, Y + 4.15 * k), 0.36 * k, 0.2 * k, facecolor="white",
                               edgecolor=GRI, lw=0.13 * PT))
    # dis duvar kalin cerceve
    kg.add_patch(Rectangle((X, Y), 7.2 * k, 4.7 * k, fill=False, lw=0.7 * PT))
    # donme daireleri (engelli)
    for cx in (0.9, 6.3):
        kg.add_patch(Circle((X + cx * k, Y + 1.25 * k), 0.75 * k, fill=False, ls=(0, (2, 1.5)), lw=0.13 * PT, color=GRI))
    # kapilar: bosluk + kanat cizgisi
    def kapi(x, y, w, yatay=True):
        if yatay:
            kg.plot([X + x * k, X + (x + w) * k], [Y + y * k] * 2, color="white", lw=1.4 * PT, solid_capstyle="butt")
            kg.plot([X + x * k, X + x * k], [Y + y * k, Y + (y - w * 0.85) * k], color=SIYAH, lw=0.25 * PT)
        else:
            kg.plot([X + x * k] * 2, [Y + y * k, Y + (y + w) * k], color="white", lw=1.4 * PT, solid_capstyle="butt")
            kg.plot([X + x * k, X + (x + w * 0.85 * (1 if x < 3 else -1)) * k], [Y + y * k] * 2, color=SIYAH,
                    lw=0.25 * PT)
    kapi(2.95, 0.0, 1.3)          # ana giris (temiz)
    kapi(1.8, 0.25, 0.9, False)   # engelli 1
    kapi(5.4, 0.25, 0.9, False)   # engelli 2
    kapi(2.25, 1.5, 0.8)          # kadin lavabo
    kapi(4.05, 1.5, 0.8)          # erkek lavabo
    kapi(0.0, 3.0, 0.9, False)    # servis disaridan
    kapi(7.2, 3.0, 0.9, False)
    # akis oklari
    def ok(p, q, renk, ls="-"):
        kg.add_patch(FancyArrowPatch((X + p[0] * k, Y + p[1] * k), (X + q[0] * k, Y + q[1] * k), arrowstyle="-|>",
                                     mutation_scale=6, lw=0.6 * PT, color=renk, ls=ls))
    ok((3.6, -1.6), (3.6, 0.7), SIYAH)
    ok((3.0, 0.8), (2.6, 2.0), SIYAH)
    ok((4.2, 0.8), (4.6, 2.0), SIYAH)
    ok((-1.6, 3.4), (0.6, 3.4), "#7a7a7a", ls=(0, (3, 2)))
    ok((8.8, 3.4), (6.6, 3.4), "#7a7a7a", ls=(0, (3, 2)))
    kg.text(X + 3.6 * k, Y - 2.0 * k, "kullanıcı girişi (temiz hat)", fontsize=f(1.9), ha="center", va="top")
    kg.text(X - 1.7 * k, Y + 3.75 * k, "personel\n(kirli hat)", fontsize=f(1.8), ha="center", va="bottom", color=KOYU)
    kg.text(X + 8.9 * k, Y + 3.75 * k, "personel\n(kirli hat)", fontsize=f(1.8), ha="center", va="bottom", color=KOYU)
    # olcu
    kg.plot([X, X + 7.2 * k], [Y + 5.4 * k] * 2, color=SIYAH, lw=0.13 * PT)
    for xx in (0, 1.8, 5.4, 7.2):
        kg.plot([X + xx * k - 0.8, X + xx * k + 0.8], [Y + 5.4 * k - 0.8, Y + 5.4 * k + 0.8], color=SIYAH, lw=0.35 * PT)
    for a, b in ((0, 1.8), (1.8, 5.4), (5.4, 7.2)):
        kg.text(X + (a + b) / 2 * k, Y + 5.4 * k + 1.0, f"{(b - a) * 100:.0f}", fontsize=f(1.9), ha="center", va="bottom")
    kg.plot([X + 7.9 * k] * 2, [Y, Y + 4.7 * k], color=SIYAH, lw=0.13 * PT)
    for yy in (0, 4.7):
        kg.plot([X + 7.9 * k - 0.8, X + 7.9 * k + 0.8], [Y + yy * k - 0.8, Y + yy * k + 0.8], color=SIYAH, lw=0.35 * PT)
    kg.text(X + 7.9 * k + 1.2, Y + 2.35 * k, "470", fontsize=f(1.9), rotation=90, va="center")


def pafta2():
    fig, kg = pafta("WC ÇEKİRDEĞİ VE İLİŞKİ ŞEMASI", "P-00b")
    baslik(kg, 20, 272, "TİP WC ÇEKİRDEĞİ  1/75",
           "2 engelli + 2 kadın + 2 erkek · kafe, konaklama, çocuk ve yetişkin atölyelerinde birer adet")
    wc_cekirdegi(kg, 62, 172)
    # hiyerarsi
    hx, hy = 30, 140
    kg.text(hx, hy, "HİYERARŞİ", fontsize=f(3.0), fontweight="bold", va="bottom")
    kg.plot([hx, hx + 150], [hy - 1.6, hy - 1.6], color=SIYAH, lw=0.35 * PT)
    for i, s in enumerate(P["wc_cekirdegi"]["hiyerarsi"]):
        xx = hx + i * 38
        ton = ["#ffffff", "#e6e6e6", "#bdbdbd", "#7a7a7a"][i]
        kg.add_patch(Rectangle((xx, hy - 16), 34, 9, facecolor=ton, edgecolor=SIYAH, lw=0.2 * PT))
        sat = s.split(":")
        kg.text(xx + 17, hy - 11.5, sat[0].strip(), fontsize=f(2.0), ha="center", va="center", fontweight="bold",
                color="white" if i == 3 else SIYAH)
        if len(sat) > 1:
            kg.text(xx + 17, hy - 20, sat[1].strip(), fontsize=f(1.8), ha="center", va="center", color=KOYU, wrap=True)
        if i < 3:
            kg.annotate("", xy=(xx + 37.5, hy - 11.5), xytext=(xx + 34.5, hy - 11.5),
                        arrowprops=dict(arrowstyle="-|>", lw=0.4, color=SIYAH))
    ty = hy - 32
    kg.text(hx, ty, "TEMİZ / KİRLİ AYRIMI", fontsize=f(3.0), fontweight="bold", va="bottom")
    kg.plot([hx, hx + 150], [ty - 1.6, ty - 1.6], color=SIYAH, lw=0.35 * PT)
    satirlar = ["Temiz hat: birim → temiz koridor → lavabo holü → kabin / engelli WC.",
                "Kirli hat: kabin arkası tesisat şaftı + temizlik ve çöp odaları;",
                "personel dışarıdan ayrı kapıyla girer, kullanıcı hattını kesmez.",
                "Lavabo holü kabinlerle koridor arasında tampon; koku ve görüş kırılır.",
                "Engelli WC'ler doğrudan temiz koridordan, cinsiyetten bağımsız erişilir."]
    for i, s in enumerate(satirlar):
        kg.text(hx, ty - 7 - i * 4.6, s, fontsize=f(2.1), va="bottom")
    # tablo: cekirdek elemanlari
    tx, tyy = 30, 58
    for e in P["wc_cekirdegi"]["elemanlar"]:
        kg.text(tx, tyy, f"{e['adet']}×  {e['ad']}", fontsize=f(1.9), va="bottom")
        kg.text(tx + 75, tyy, e["olcu"], fontsize=f(1.9), va="bottom", color=KOYU)
        kg.text(tx + 110, tyy, f"{e['adet'] * e['m2']:.2f} m²", fontsize=f(1.9), va="bottom", ha="right")
        tyy -= 3.9
    kg.plot([tx, tx + 110], [tyy + 3.2, tyy + 3.2], color=SIYAH, lw=0.25 * PT)
    top = sum(e["adet"] * e["m2"] for e in P["wc_cekirdegi"]["elemanlar"])
    kg.text(tx, tyy - 0.6, "Çekirdek net", fontsize=f(2.1), va="bottom", fontweight="bold")
    kg.text(tx + 110, tyy - 0.6, f"{top:.2f} m²", fontsize=f(2.1), va="bottom", ha="right", fontweight="bold")

    # --- iliski semasi
    baslik(kg, 225, 272, "İLİŞKİ ŞEMASI", "daire alanı birimin net alanıyla orantılı · kalın çizgi doğrudan bağlantı")
    pav = {}
    for b in P["birimler"]:
        pav.setdefault(b["pavyon"], 0)
        pav[b["pavyon"]] += b["net"]
    konum = {"A · Giriş": (300, 190), "B · Sergi": (258, 222), "C · Kafe": (345, 222), "D · Çocuk": (262, 145),
             "E · Yetişkin": (318, 128), "F · Konaklama": (380, 165)}
    ac = {"Çocuk parkı": (232, 112, park), "Orta avlu": (352, 100, 90)}
    baglar = [("A · Giriş", "B · Sergi", 1), ("A · Giriş", "C · Kafe", 1), ("A · Giriş", "D · Çocuk", 1),
              ("A · Giriş", "E · Yetişkin", 1), ("C · Kafe", "F · Konaklama", 1), ("A · Giriş", "F · Konaklama", 0),
              ("D · Çocuk", "E · Yetişkin", 0), ("B · Sergi", "C · Kafe", 0)]
    for a, b, guclu in baglar:
        (x1, y1), (x2, y2) = konum[a], konum[b]
        kg.plot([x1, x2], [y1, y2], color=SIYAH, lw=(0.6 if guclu else 0.2) * PT, ls="-" if guclu else (0, (3, 2)),
                zorder=1)
    kg.plot([konum["D · Çocuk"][0], ac["Çocuk parkı"][0]], [konum["D · Çocuk"][1], ac["Çocuk parkı"][1]],
            color=SIYAH, lw=0.6 * PT, zorder=1)
    for ad, (x, y) in konum.items():
        r = math.sqrt(pav[ad] / math.pi) * 2.1
        kg.add_patch(Circle((x, y), r, facecolor=PAVYON_TON[ad[0]], edgecolor=SIYAH, lw=0.25 * PT, zorder=2))
        renk = "white" if ad[0] in "ABC" else SIYAH
        kg.text(x, y + 1.5, ad.split("·")[1].strip().upper(), fontsize=f(2.3), ha="center", va="center",
                fontweight="bold", color=renk, zorder=3)
        kg.text(x, y - 2.5, f"{pav[ad]} m²", fontsize=f(2.0), ha="center", va="center", color=renk, zorder=3)
    for ad, (x, y, m2) in ac.items():
        r = math.sqrt(m2 / math.pi) * 2.1
        kg.add_patch(Circle((x, y), r, facecolor="white", edgecolor=SIYAH, lw=0.25 * PT, ls=(0, (2, 1.5)),
                            hatch="..", zorder=2))
        kg.text(x, y, f"{ad.upper()}\n{m2} m²", fontsize=f(1.9), ha="center", va="center", zorder=3,
                bbox=dict(facecolor="white", edgecolor="none", pad=0.5))
    kg.text(225, 75, "Gürültülü uç: kafe + çocuk atölyesi + park.  Sessiz uç: konaklama.", fontsize=f(2.1))
    kg.text(225, 70, "Lobi (A) merkezde: her pavyona en kısa geçit buradan dağılır.", fontsize=f(2.1))
    kg.text(225, 65, "Depo (E4) atölyeler arasında, servis yoluna açılır.", fontsize=f(2.1))
    return fig


def main():
    sayfalar = [("pafta_P-00_ihtiyac_programi", pafta1()), ("pafta_P-00b_wc_ve_iliski", pafta2())]
    with PdfPages(os.path.join(CIKTI, "ihtiyac_programi.pdf")) as pdf:
        for ad, fig in sayfalar:
            pdf.savefig(fig)
            fig.savefig(os.path.join(CIKTI, ad + ".png"), dpi=150)
            plt.close(fig)
    print("net", net, "brut", brut, "koridor", kor, "park", park, "peyzaj", peyzaj)


if __name__ == "__main__":
    main()
