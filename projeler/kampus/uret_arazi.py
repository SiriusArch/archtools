"""kampus: P-01 arazi ve erisim analizi paftasi (A3).

Kullanim: python3 arazi.py && python3 uret_arazi.py v1
Cikti   : cikti/<surum>/arazi_erisim.pdf, pafta_P-01_arazi_erisim.png, arazi_parsel.dxf
"""
import json
import math
import os

import ezdxf
from matplotlib.patches import FancyArrowPatch, Polygon as MPoly, Rectangle
from shapely.geometry import box, shape
from shapely.geometry import Polygon as SPoly

import uret_program as U
from uret_program import GRI, PT, SIYAH, baslik, f, pafta, plt

KOK = U.KOK
A = json.load(open(os.path.join(KOK, "kaynak", "arazi_yerel.json"), encoding="utf-8"))
M = json.load(open(os.path.join(KOK, "model.json"), encoding="utf-8"))["arazi"]
W, H = M["parsel_mm"]
AKS = A["akslar"]
YOL = shape(A["yollar"])
BINA = [(SPoly(b["poly"]), b["h"]) for b in A["binalar"]]
GIR = M["girisler"]
ACI = M["donusum"]["aci_derece"]
KOSE_AD = {"KB": "kuzey-batı", "KD": "kuzey-doğu", "GD": "güney-doğu", "GB": "güney-batı"}


def cizici(kg, ox, oy, olcek, pencere):
    """yerel mm -> kagit mm. pencere: kirpma kutusu (yerel mm)."""
    k = 1 / olcek
    pen = box(*pencere)
    T = lambda x, y: (ox + x * k, oy + y * k)

    def poly(g, **kw):
        g = g.intersection(pen)
        for p in getattr(g, "geoms", [g]):
            if p.is_empty or p.geom_type != "Polygon":
                continue
            kg.add_patch(MPoly([T(x, y) for x, y in p.exterior.coords], closed=True, **kw))
            for h in p.interiors:
                kg.add_patch(MPoly([T(x, y) for x, y in h.coords], closed=True, facecolor="white",
                                   edgecolor=kw.get("edgecolor", "none"), lw=kw.get("lw", 0)))

    def cizgi(pts, **kw):
        xs, ys = zip(*[T(x, y) for x, y in pts])
        kg.plot(xs, ys, **kw)

    return T, poly, cizgi, pen


def kuzey_oku(kg, x, y, r=6):
    a = math.radians(ACI)  # dunya kuzeyi yerelde ACI kadar saat yonu tersine doner
    ux, uy = -math.sin(a), math.cos(a)
    px, py = uy, -ux
    kg.add_patch(MPoly([(x + ux * r, y + uy * r), (x - ux * r * 0.6 + px * r * 0.45, y - uy * r * 0.6 + py * r * 0.45),
                        (x - ux * r * 0.3, y - uy * r * 0.3)], closed=True, facecolor=SIYAH, edgecolor=SIYAH,
                       lw=0.2 * PT))
    kg.add_patch(MPoly([(x + ux * r, y + uy * r), (x - ux * r * 0.6 - px * r * 0.45, y - uy * r * 0.6 - py * r * 0.45),
                        (x - ux * r * 0.3, y - uy * r * 0.3)], closed=True, facecolor="white", edgecolor=SIYAH,
                       lw=0.2 * PT))
    kg.text(x + ux * (r + 2.6), y + uy * (r + 2.6), "K", fontsize=f(2.6), ha="center", va="center", fontweight="bold")


def olcek_cubugu(kg, x, y, olcek, adim_m, n=4):
    k = 1000 / olcek
    for i in range(n):
        kg.add_patch(Rectangle((x + i * adim_m * k, y), adim_m * k, 1.2, facecolor=SIYAH if i % 2 == 0 else "white",
                               edgecolor=SIYAH, lw=0.13 * PT))
        kg.text(x + i * adim_m * k, y - 1.2, str(i * adim_m), fontsize=f(1.8), ha="center", va="top")
    kg.text(x + n * adim_m * k, y - 1.2, f"{n * adim_m} m", fontsize=f(1.8), ha="center", va="top")


def ok(kg, p0, p1, lw=0.5, ms=9):
    kg.add_patch(FancyArrowPatch(p0, p1, arrowstyle="-|>", mutation_scale=ms, lw=lw * PT, color=SIYAH,
                                 shrinkA=0, shrinkB=0, zorder=6))


# ------------------------------------------------------------------ sol: erisim analizi 1/1000
def harita(kg):
    olcek = 1000
    ox, oy = 112, 152
    pencere = (-90000, -105000, 95000, 108000)
    T, poly, cizgi, pen = cizici(kg, ox, oy, olcek, pencere)
    x0, y0 = T(pencere[0], pencere[1])
    x1, y1 = T(pencere[2], pencere[3])
    kg.add_patch(Rectangle((x0, y0), x1 - x0, y1 - y0, facecolor="#f3f3f3", edgecolor="none", zorder=0))
    poly(YOL, facecolor="white", edgecolor="none", zorder=1)
    for b, h in BINA:
        kat = max(1, round(h / 3200))
        poly(b, facecolor="#cfcfcf", edgecolor="#6e6e6e", lw=0.13 * PT, zorder=2)
        c = b.centroid
        if pen.contains(c) and b.area > 40e6:
            kg.text(*T(c.x, c.y), f"{kat}K", fontsize=f(1.7), ha="center", va="center", color="#555", zorder=3)
    # sokak akslari
    for a, b in A["iskelet"]:
        cizgi([a, b], color="#9a9a9a", lw=0.1 * PT, zorder=3)
    # akis yogunlugu
    ymax = max(v for _, _, v in A["yogunluk"])
    yog = {(round(x), round(y)): v for x, y, v in A["yogunluk"]}
    for a, b in A["iskelet"]:
        va = yog.get((round(a[0]), round(a[1])))
        vb = yog.get((round(b[0]), round(b[1])))
        if va and vb:
            v = min(va, vb) / ymax
            cizgi([a, b], color=SIYAH, lw=(0.25 + 2.6 * v) * PT, solid_capstyle="round", zorder=4)
    # parsel
    pr = box(-W / 2, -H / 2, W / 2, H / 2)
    poly(pr, facecolor="white", edgecolor=SIYAH, lw=0.5 * PT, hatch="////", zorder=5)
    kg.text(*T(0, 0), "PARSEL\n1200 m²", fontsize=f(2.1), ha="center", va="center", fontweight="bold", zorder=6,
            bbox=dict(facecolor="white", edgecolor="none", pad=0.6))
    # girisler
    for g in GIR:
        gx, gy = g["x"], g["y"]
        ux, uy = g["yon"]
        ok(kg, T(gx + ux * 13000, gy + uy * 13000), T(gx, gy), lw=[1.6, 1.1, 0.7, 0.4][g["kademe"] - 1],
           ms=[14, 11, 8, 6][g["kademe"] - 1])
        tx, ty = T(gx + ux * 17000, gy + uy * 17000)
        kg.text(tx, ty, f"{g['ad']}\n{g['kademe']}. kad.", fontsize=f(2.3), ha="center", va="center",
                fontweight="bold", zorder=7, bbox=dict(facecolor="white", edgecolor=SIYAH, lw=0.2 * PT, pad=1.2,
                                                       boxstyle="circle"))
    kg.add_patch(Rectangle((x0, y0), x1 - x0, y1 - y0, fill=False, lw=0.25 * PT, zorder=8))
    kuzey_oku(kg, x1 - 10, y1 - 12)
    olcek_cubugu(kg, x0, y0 - 6, olcek, 10, 5)
    kg.text(x0 + 70, y0 - 6.6, "1/1000", fontsize=f(2.2), va="bottom")
    return x0, y0, x1, y1


# ------------------------------------------------------------------ sag: parsel ve girisler 1/500
def parsel(kg):
    olcek = 500
    ox, oy = 318, 178
    pencere = (-27000, -32000, 27000, 32000)
    T, poly, cizgi, pen = cizici(kg, ox, oy, olcek, pencere)
    poly(YOL, facecolor="#efefef", edgecolor="none", zorder=1)
    for b, h in BINA:
        poly(b, facecolor="#cfcfcf", edgecolor="#6e6e6e", lw=0.13 * PT, zorder=2)
    # sokak akslari (aks cizgisi, cizgi-nokta)
    aks_cizgi = dict(color=SIYAH, lw=0.13 * PT, ls=(0, (8, 2, 1, 2)), zorder=3)
    for ad, x in (("bati", AKS["bati"]), ("dogu", AKS["dogu"])):
        cizgi([(x, pencere[1]), (x, pencere[3])], **aks_cizgi)
    for ad, y in (("kuzey", AKS["kuzey"]), ("guney", AKS["guney"])):
        cizgi([(pencere[0], y), (pencere[2], y)], **aks_cizgi)
    # sokak adlari
    lbl = dict(fontsize=f(1.9), color="#444", ha="center", va="center", zorder=4)
    kg.text(*T(AKS["bati"] - 1600, 12000), "BATI SOKAĞI", rotation=90, **lbl)
    kg.text(*T(AKS["dogu"] + 1600, 12000), "DOĞU SOKAĞI", rotation=90, **lbl)
    kg.text(*T(0, AKS["kuzey"] + 1500), "KUZEY CADDESİ", **lbl)
    kg.text(*T(0, AKS["guney"] - 1500), "GÜNEY CADDESİ", **lbl)
    # eski yesil alan
    cizgi(A["eski_yesil"], color="#777", lw=0.13 * PT, ls=(0, (3, 2)), zorder=4)
    ey = SPoly(A["eski_yesil"])
    # parsel
    pr = box(-W / 2, -H / 2, W / 2, H / 2)
    poly(pr, facecolor="white", edgecolor=SIYAH, lw=0.5 * PT, zorder=5)
    kg.text(*T(0, 2000), "PARSEL", fontsize=f(3.5), ha="center", va="center", fontweight="bold", zorder=6)
    kg.text(*T(0, -1200), "30.00 × 40.00 = 1200 m²", fontsize=f(2.3), ha="center", va="center", zorder=6)
    # girisler: kosede kavsaga bakan giris kapisi (6 m pah) + ok
    for g in GIR:
        gx, gy = g["x"], g["y"]
        ux, uy = g["yon"]
        sx, sy = math.copysign(1, gx), math.copysign(1, gy)
        # kose pahi (giris agzi)
        pah = [(gx - sx * g["pah_mm"], gy), (gx, gy), (gx, gy - sy * g["pah_mm"])]
        kg.add_patch(MPoly([T(*p) for p in pah], closed=True, facecolor="#9a9a9a", edgecolor=SIYAH,
                           lw=0.25 * PT, zorder=6))
        kx, ky = g["kavsak"]
        cizgi([(kx, ky), (gx - ux * 6000, gy - uy * 6000)], color=SIYAH, lw=0.18 * PT, ls=(0, (2, 1.5)), zorder=6)
        ok(kg, T(kx, ky), T(gx - ux * 1500, gy - uy * 1500), lw=0.45, ms=8)
        kg.add_patch(plt.Circle(T(kx, ky), 0.9, facecolor="white", edgecolor=SIYAH, lw=0.2 * PT, zorder=7))
        tx, ty = T(gx - ux * 6800 - sx * 2600, gy - uy * 6800)
        kg.text(tx, ty, f"{g['ad']}", fontsize=f(3.0), ha="center", va="center", fontweight="bold", zorder=7)
        kg.text(tx, ty - 2.6, ["ana giriş", "2. kademe", "3. kademe", "4. kademe"][g["kademe"] - 1], fontsize=f(1.9), ha="center", va="center", zorder=7)
    # olculer (cm, tick)
    def olcu(p0, p1, metin, ofs, yatay):
        (ax_, ay_), (bx_, by_) = T(*p0), T(*p1)
        if yatay:
            y = ay_ + ofs
            kg.plot([ax_, bx_], [y, y], color=SIYAH, lw=0.13 * PT, zorder=7)
            for x in (ax_, bx_):
                kg.plot([x, x], [ay_ + (1 if ofs > 0 else -1), y + (1.2 if ofs > 0 else -1.2)], color=SIYAH, lw=0.13 * PT, zorder=7)
                kg.plot([x - 0.8, x + 0.8], [y - 0.8, y + 0.8], color=SIYAH, lw=0.35 * PT, zorder=7)
            kg.text((ax_ + bx_) / 2, y + 0.6, metin, fontsize=f(2.0), ha="center", va="bottom", zorder=7)
        else:
            x = ax_ + ofs
            kg.plot([x, x], [ay_, by_], color=SIYAH, lw=0.13 * PT, zorder=7)
            for y in (ay_, by_):
                kg.plot([ax_ + (1 if ofs > 0 else -1), x + (1.2 if ofs > 0 else -1.2)], [y, y], color=SIYAH, lw=0.13 * PT, zorder=7)
                kg.plot([x - 0.8, x + 0.8], [y - 0.8, y + 0.8], color=SIYAH, lw=0.35 * PT, zorder=7)
            kg.text(x + 0.6, (ay_ + by_) / 2, metin, fontsize=f(2.0), ha="left", va="center", rotation=90, zorder=7)
    olcu((-W / 2, H / 2), (W / 2, H / 2), "3000", 4, True)
    olcu((W / 2, -H / 2), (W / 2, H / 2), "4000", 3, False)
    x0, y0 = T(pencere[0], pencere[1])
    x1, y1 = T(pencere[2], pencere[3])
    kg.add_patch(Rectangle((x0, y0), x1 - x0, y1 - y0, fill=False, lw=0.25 * PT, zorder=8))
    kuzey_oku(kg, x1 - 8, y1 - 10, r=4.5)
    olcek_cubugu(kg, x0, y0 - 6, olcek, 5, 4)
    kg.text(x0 + 50, y0 - 6.6, "1/500", fontsize=f(2.2), va="bottom")
    return x0, y0, x1, y1


def pafta_arazi():
    fig, kg = pafta("ARAZİ VE ERİŞİM ANALİZİ", "P-01")
    hx0, hy0, hx1, hy1 = harita(kg)
    baslik(kg, 20, 272, "ERİŞİM ANALİZİ", "giriş kademeleri saha bilgisine göre: G4 > G3 > G2 > G1")
    px0, py0, px1, py1 = parsel(kg)
    baslik(kg, px0, 272, "PARSEL VE GİRİŞLER", "30 × 40 m, mevcut yeşil alanın ortasına oturtuldu")
    # aciklama
    x, y = 230, 96
    kg.text(x, y, "GİRİŞLER", fontsize=f(2.8), fontweight="bold", va="bottom")
    kg.plot([x, x + 175], [y - 1.2, y - 1.2], color=SIYAH, lw=0.25 * PT)
    satirlar = []
    sokak = {"KB": "batı sokağı + kuzey caddesi", "KD": "doğu sokağı + kuzey caddesi",
             "GD": "doğu sokağı + güney caddesi", "GB": "batı sokağı + güney caddesi"}
    for g in sorted(GIR, key=lambda g: g["kademe"]):
        satirlar.append((g["ad"], KOSE_AD[g["kose"]] + " köşesi", sokak[g["kose"]], f"{g['kademe']}. kademe · ağız {g['pah_mm'] / 1000:.1f} m"))
    for i, (a, b, c, d) in enumerate(satirlar):
        yy = y - 5.5 - i * 4.6
        kg.text(x, yy, a, fontsize=f(2.3), fontweight="bold", va="bottom")
        kg.text(x + 10, yy, b, fontsize=f(2.2), va="bottom")
        kg.text(x + 52, yy, c, fontsize=f(2.2), va="bottom", color="#333")
        kg.text(x + 175, yy, d, fontsize=f(2.3), va="bottom", ha="right", fontweight="bold")
    yy = y - 5.5 - 4 * 4.6 - 2
    kg.text(x, yy, "kademe: saha bilgisi (kullanıcı). Haritadaki akış çizgileri yalnız bina alanına dayalı model tahminidir.", fontsize=f(1.8), color=GRI, va="bottom")
    notlar = [
        "Ada dört yandan sokakla çevrili; dört köşe birer kavşak.",
        "Sonuç dört köşe: her giriş iki sokağın akışını birden yakalar,",
        "giriş ekseni kavşak merkezine (iki sokak aksının kesişimi) bakar.",
        "Akış güçten zayıfa G4 → G3 → G2 → G1: güney cephesi ana yüz.",
        "G4 ana giriş (lobi), G3 ikinci giriş; kuzey köşeler sakin taraf.",
        "Giriş ağzı kademeye göre: 6.0 / 4.5 / 3.5 / 2.5 m pah.",
        "Kesik çizgi: mevcut yeşil alan (31.3 × 43.6 = 1365 m²).",
    ]
    for i, n in enumerate(notlar):
        kg.text(x, yy - 6 - i * 3.9, "— " + n, fontsize=f(2.0), va="bottom")
    # lejant (harita)
    lx, ly = 20, 30
    lej = [("blok", "#cfcfcf", "Çevre binalar (nK = kat)"), ("cizgi", None, "Model akış tahmini (bina alanı)"),
           ("tarama", None, "Parsel"), ("aks", None, "Sokak aksı")]
    for i, (t, c, s) in enumerate(lej):
        xx = lx + (i % 2) * 95
        yy = ly - (i // 2) * 6
        if t == "blok":
            kg.add_patch(Rectangle((xx, yy), 6, 3, facecolor=c, edgecolor="#6e6e6e", lw=0.13 * PT))
        elif t == "cizgi":
            kg.plot([xx, xx + 6], [yy + 1.5, yy + 1.5], color=SIYAH, lw=2 * PT)
        elif t == "tarama":
            kg.add_patch(Rectangle((xx, yy), 6, 3, facecolor="white", edgecolor=SIYAH, lw=0.4 * PT, hatch="////"))
        else:
            kg.plot([xx, xx + 6], [yy + 1.5, yy + 1.5], color="#9a9a9a", lw=0.3 * PT)
        kg.text(xx + 8, yy + 1.5, s, fontsize=f(2.0), va="center")
    return fig


def dxf_yaz(yol):
    doc = ezdxf.new("R2010", setup=True)
    doc.units = ezdxf.units.MM
    msp = doc.modelspace()
    for ad, renk in (("PARSEL", 7), ("YOL", 8), ("BINA", 9), ("AKS", 1), ("GIRIS", 5), ("ESKI_YESIL", 3)):
        doc.layers.add(ad, color=renk)
    doc.layers.get("AKS").dxf.linetype = "DASHDOT"
    msp.add_lwpolyline([(-W / 2, -H / 2), (W / 2, -H / 2), (W / 2, H / 2), (-W / 2, H / 2)], close=True,
                       dxfattribs={"layer": "PARSEL"})
    for p in getattr(YOL, "geoms", [YOL]):
        msp.add_lwpolyline(list(p.exterior.coords), close=True, dxfattribs={"layer": "YOL"})
    for b, h in BINA:
        msp.add_lwpolyline(list(b.exterior.coords), close=True, dxfattribs={"layer": "BINA"})
    msp.add_lwpolyline(A["eski_yesil"], close=True, dxfattribs={"layer": "ESKI_YESIL"})
    for x in (AKS["bati"], AKS["dogu"]):
        msp.add_line((x, -60000), (x, 60000), dxfattribs={"layer": "AKS"})
    for y in (AKS["kuzey"], AKS["guney"]):
        msp.add_line((-50000, y), (50000, y), dxfattribs={"layer": "AKS"})
    for g in GIR:
        kx, ky = g["kavsak"]
        msp.add_line((g["x"], g["y"]), (kx, ky), dxfattribs={"layer": "GIRIS"})
        msp.add_text(g["ad"], height=1200, dxfattribs={"layer": "GIRIS"}).set_placement(
            (g["x"] - g["yon"][0] * 4000, g["y"] - g["yon"][1] * 4000))
    doc.saveas(yol)


def main():
    from matplotlib.backends.backend_pdf import PdfPages
    fig = pafta_arazi()
    with PdfPages(os.path.join(U.CIKTI, "arazi_erisim.pdf")) as pdf:
        pdf.savefig(fig)
    fig.savefig(os.path.join(U.CIKTI, "pafta_P-01_arazi_erisim.png"), dpi=150)
    plt.close(fig)
    dxf_yaz(os.path.join(U.CIKTI, "arazi_parsel.dxf"))
    print("tamam", U.CIKTI)


if __name__ == "__main__":
    main()
