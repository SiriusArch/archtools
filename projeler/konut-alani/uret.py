"""konut-alani: model.json + SketchUp yuz verisinden vaziyet plani, kesit ve gorunus paftalari uretir.

Kullanim: python3 uret.py [surum]    (varsayilan surum model.json'daki "surum")
Cikti: cikti/<surum>/  -> paftalar.pdf, pafta_*.png, *.dxf
"""
import json
import math
import os
import sys

import ezdxf
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.backends.backend_pdf import PdfPages
from matplotlib.patches import PathPatch
from matplotlib.path import Path
from shapely.geometry import LineString, MultiLineString, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import polygonize, unary_union

KOK = os.path.dirname(os.path.abspath(__file__))
M = json.load(open(os.path.join(KOK, "model.json"), encoding="utf-8"))
SURUM = sys.argv[1] if len(sys.argv) > 1 else M["surum"]
CIKTI = os.path.join(KOK, "cikti", SURUM)
os.makedirs(CIKTI, exist_ok=True)
VERI = json.load(open(os.path.join(KOK, M["kaynak"]), encoding="utf-8"))
YOLLAR = json.load(open(os.path.join(KOK, "kaynak", "yollar_birlesik.json"), encoding="utf-8"))
TASARIM = set(M["tasarim_katmanlari"])
CEVRE = set(M["cevre_katmanlari"])

PT = 72 / 25.4  # mm -> pt
plt.rcParams["font.family"] = "DejaVu Sans"
plt.rcParams["hatch.linewidth"] = 0.25
plt.rcParams["pdf.fonttype"] = 42

SIYAH, KOYU, GRI, ACIK = "#000000", "#4a4a4a", "#8c8c8c", "#bdbdbd"


def kot_yazi(z_mm):
    if abs(z_mm) < 5:
        return "±0.00"
    return f"{'+' if z_mm > 0 else '-'}{abs(z_mm) / 1000:.2f}"


# ---------------------------------------------------------------- cizim toplayici
class Gorunum:
    """Model biriminde (mm) cizim ogeleri; hem matplotlib'e hem DXF'e basilir."""

    def __init__(self, olcek):
        self.olcek = olcek
        self.ogeler = []

    def cizgi(self, pts, lw=0.18, renk=SIYAH, kapali=False, dolgu=None, desen=None,
              z=2, katman="CIZGI", ls="-", delikler=()):
        self.ogeler.append(dict(t="p", pts=[tuple(p) for p in pts], lw=lw, renk=renk, kapali=kapali,
                                dolgu=dolgu, desen=desen, z=z, katman=katman, ls=ls,
                                delikler=[[tuple(p) for p in d] for d in delikler]))

    def yazi(self, x, y, s, h=2.5, ha="center", va="center", aci=0, renk=SIYAH, z=20, katman="YAZI",
             kalin=False):
        self.ogeler.append(dict(t="y", x=x, y=y, s=s, h=h, ha=ha, va=va, aci=aci, renk=renk, z=z,
                                katman=katman, kalin=kalin))

    # -- matplotlib
    def mpl(self, ax):
        for o in self.ogeler:
            if o["t"] == "p":
                if o["dolgu"] is not None or o["desen"]:
                    halkalar = [o["pts"]] + o["delikler"]
                    verts, kodlar = [], []
                    for h in halkalar:
                        verts += list(h) + [h[0]]
                        kodlar += [Path.MOVETO] + [Path.LINETO] * (len(h) - 1) + [Path.CLOSEPOLY]
                    ax.add_patch(PathPatch(Path(verts, kodlar), facecolor=o["dolgu"] or "none",
                                           edgecolor=o["renk"] if o["lw"] > 0 else "none",
                                           lw=o["lw"] * PT, hatch=o["desen"], zorder=o["z"], ls=o["ls"],
                                           joinstyle="miter"))
                else:
                    pts = o["pts"] + ([o["pts"][0]] if o["kapali"] else [])
                    xs, ys = zip(*pts)
                    ax.plot(xs, ys, color=o["renk"], lw=o["lw"] * PT, zorder=o["z"], ls=o["ls"],
                            solid_joinstyle="miter", solid_capstyle="butt")
            else:
                ax.text(o["x"], o["y"], o["s"], fontsize=o["h"] / 0.72 * PT, ha=o["ha"], va=o["va"],
                        rotation=o["aci"], color=o["renk"], zorder=o["z"],
                        fontweight="bold" if o["kalin"] else "normal", rotation_mode="anchor")

    # -- DXF (gercek olcu, mm)
    def dxf(self, yol):
        doc = ezdxf.new("R2010", setup=True)
        doc.units = ezdxf.units.MM
        msp = doc.modelspace()
        for o in self.ogeler:
            k = o["katman"]
            if k not in doc.layers:
                doc.layers.add(k)
            if o["t"] == "p":
                lw = min(ezdxf.lldxf.const.VALID_DXF_LINEWEIGHTS, key=lambda v: abs(v - o["lw"] * 100))
                at = {"layer": k, "lineweight": lw}
                if o["ls"] in ("--", (0, (4, 2))):
                    at["linetype"] = "DASHED"
                elif o["ls"] == "-.":
                    at["linetype"] = "DASHDOT"
                if o["lw"] > 0 or o["dolgu"] is None:
                    msp.add_lwpolyline(o["pts"], close=o["kapali"] or o["dolgu"] is not None, dxfattribs=at)
                if o["dolgu"] in (SIYAH, KOYU):
                    h = msp.add_hatch(color=7 if o["dolgu"] == SIYAH else 8, dxfattribs={"layer": k})
                    h.paths.add_polyline_path(o["pts"], is_closed=True)
                    for d in o["delikler"]:
                        h.paths.add_polyline_path(d, is_closed=True)
            else:
                t = msp.add_text(o["s"], height=o["h"] * self.olcek,
                                 dxfattribs={"layer": k, "rotation": o["aci"], "style": "OpenSans"})
                hz = {"left": ezdxf.enums.TextEntityAlignment.MIDDLE_LEFT,
                      "right": ezdxf.enums.TextEntityAlignment.MIDDLE_RIGHT}.get(
                    o["ha"], ezdxf.enums.TextEntityAlignment.MIDDLE_CENTER)
                t.set_placement((o["x"], o["y"]), align=hz)
        doc.saveas(yol)


# ---------------------------------------------------------------- ortak semboller
def olcu(g, p1, p2, ofset, yazi=None, h=2.5):
    """Hizali olcu: p1-p2 arasi, normal yonde ofset (mm model). Uclar egik cizgi (tick)."""
    s = g.olcek
    dx, dy = p2[0] - p1[0], p2[1] - p1[1]
    L = math.hypot(dx, dy)
    ux, uy = dx / L, dy / L
    nx, ny = -uy, ux
    a = (p1[0] + nx * ofset, p1[1] + ny * ofset)
    b = (p2[0] + nx * ofset, p2[1] + ny * ofset)
    sgn = 1 if ofset >= 0 else -1
    for p, q in ((p1, a), (p2, b)):
        g.cizgi([(p[0] + nx * sgn * 1.5 * s, p[1] + ny * sgn * 1.5 * s),
                 (q[0] + nx * sgn * 1.5 * s, q[1] + ny * sgn * 1.5 * s)], lw=0.13, katman="OLCU")
    g.cizgi([(a[0] - ux * 1.5 * s, a[1] - uy * 1.5 * s), (b[0] + ux * 1.5 * s, b[1] + uy * 1.5 * s)],
            lw=0.13, katman="OLCU")
    t = 1.0 * s
    for q in (a, b):
        g.cizgi([(q[0] - (ux + nx) * t, q[1] - (uy + ny) * t), (q[0] + (ux + nx) * t, q[1] + (uy + ny) * t)],
                lw=0.35, katman="OLCU")
    aci = math.degrees(math.atan2(uy, ux))
    if aci > 90 or aci <= -90:
        aci -= 180 * (1 if aci > 0 else -1)
    nyaz = (-math.sin(math.radians(aci)), math.cos(math.radians(aci)))
    m = ((a[0] + b[0]) / 2 + nyaz[0] * 1.6 * s, (a[1] + b[1]) / 2 + nyaz[1] * 1.6 * s)
    g.yazi(m[0], m[1], yazi or f"{L / 10:.0f}", h=h, aci=aci, katman="OLCU")


def plan_kotu(g, x, y, z_mm, renk=SIYAH, h=2.5):
    s = g.olcek
    yz = kot_yazi(z_mm)
    w = (len(yz) * 0.62 * h + 1.6) * s / 2
    hh = (h + 1.6) * s / 2
    g.cizgi([(x - w, y - hh), (x + w, y - hh), (x + w, y + hh), (x - w, y + hh)], lw=0.13, renk=renk,
            kapali=True, dolgu="white", z=15, katman="KOT")
    g.yazi(x, y, yz, h=h, renk=renk, z=16, katman="KOT")


def kesit_kotu(g, x, z, z_mm, renk=SIYAH, h=2.5, cizgi_bas=None, yazi_kay=0):
    """Kesit/gorunus kotu: ucu asagi bakan ucgen, ustunde yatay cizgi ve yazi."""
    s = g.olcek
    a = 1.6 * s
    g.cizgi([(x, z), (x - a, z + a * 1.2), (x + a, z + a * 1.2)], lw=0.18, renk=renk, kapali=True,
            dolgu="white", z=15, katman="KOT")
    g.cizgi([(x - 12 * s, z), (x + a * 1.6, z)], lw=0.13, renk=renk, katman="KOT")
    if cizgi_bas is not None:
        g.cizgi([(x + a * 1.6, z), (cizgi_bas, z)], lw=0.09, renk=ACIK, ls=(0, (4, 2)), katman="KOT")
    g.yazi(x - a * 1.4, z + 1.9 * s + yazi_kay * s, kot_yazi(z_mm), h=h, ha="right", renk=renk, z=16, katman="KOT")


# ---------------------------------------------------------------- pafta
def pafta(cizim_adi, olcek_yazi, no):
    fig = plt.figure(figsize=(420 / 25.4, 297 / 25.4))
    kg = fig.add_axes([0, 0, 1, 1])
    kg.set_xlim(0, 420)
    kg.set_ylim(0, 297)
    kg.axis("off")
    kg.add_patch(plt.Rectangle((10, 10), 400, 277, fill=False, lw=0.5 * PT))
    # kunye (sag alt)
    x0, y0, w, h = 290, 10, 120, 34
    kg.add_patch(plt.Rectangle((x0, y0), w, h, fill=False, lw=0.35 * PT))
    for yy in (y0 + 8, y0 + 16, y0 + 25):
        kg.plot([x0, x0 + w], [yy, yy], color=SIYAH, lw=0.13 * PT)
    kg.plot([x0 + 60, x0 + 60], [y0, y0 + 16], color=SIYAH, lw=0.13 * PT)
    f = lambda mm: mm / 0.72 * PT

    def satir(x, y, etiket, deger, buyuk=False):
        kg.text(x + 2, y + 5.2 if not buyuk else y + 6.4, etiket, fontsize=f(1.6), color=GRI, va="bottom")
        kg.text(x + 2, y + 1.6, deger, fontsize=f(3.5 if buyuk else 2.5), va="bottom",
                fontweight="bold" if buyuk else "normal")

    satir(x0, y0 + 25, "PROJE", M["proje"], buyuk=False)
    satir(x0, y0 + 16, "ÇİZİM", cizim_adi, buyuk=False)
    satir(x0, y0 + 8, "ÖLÇEK", olcek_yazi)
    satir(x0 + 60, y0 + 8, "TARİH", M["tarih"])
    satir(x0, y0, "PAFTA NO", no)
    satir(x0 + 60, y0, "SÜRÜM", SURUM)
    return fig, kg


def gorunum_ekseni(fig, px, py, w, h, mx0, my0, olcek):
    ax = fig.add_axes([px / 420, py / 297, w / 420, h / 297])
    ax.set_xlim(mx0, mx0 + w * olcek)
    ax.set_ylim(my0, my0 + h * olcek)
    ax.set_aspect("equal")
    ax.axis("off")
    return ax


def olcek_cubugu(kg, x, y, olcek, adimlar):
    mm_m = 1000 / olcek
    onceki = 0
    for i, a in enumerate(adimlar[1:]):
        kg.add_patch(plt.Rectangle((x + onceki * mm_m, y), (a - onceki) * mm_m, 1.6,
                                   facecolor=SIYAH if i % 2 == 0 else "white", edgecolor=SIYAH, lw=0.13 * PT))
        onceki = a
    for a in adimlar:
        kg.text(x + a * mm_m, y + 2.6, f"{a:g}", fontsize=2.2 / 0.72 * PT, ha="center", va="bottom")
    kg.text(x + adimlar[-1] * mm_m + 2, y + 0.2, "m", fontsize=2.2 / 0.72 * PT, va="bottom")


def kuzey_oku(kg, x, y, r=7):
    kg.add_patch(plt.Circle((x, y), r, fill=False, lw=0.18 * PT))
    kg.add_patch(plt.Polygon([(x, y + r), (x - r * 0.38, y - r * 0.6), (x, y - r * 0.3)], closed=True,
                             facecolor=SIYAH, edgecolor=SIYAH, lw=0.13 * PT))
    kg.add_patch(plt.Polygon([(x, y + r), (x + r * 0.38, y - r * 0.6), (x, y - r * 0.3)], closed=True,
                             facecolor="white", edgecolor=SIYAH, lw=0.13 * PT))
    kg.text(x, y + r + 1.6, "K", fontsize=3.5 / 0.72 * PT, ha="center", va="bottom", fontweight="bold")


def baslik(kg, x, y, s, olcek_yazi):
    kg.text(x, y, s, fontsize=3.5 / 0.72 * PT, fontweight="bold", va="bottom")
    w = len(s) * 3.5 * 1.02
    kg.plot([x, x + w], [y - 1.2, y - 1.2], color=SIYAH, lw=0.35 * PT)
    kg.text(x + w + 3, y, olcek_yazi, fontsize=2.5 / 0.72 * PT, va="bottom")


# ---------------------------------------------------------------- hatlar
YONLER = ["DOĞU", "KUZEYDOĞU", "KUZEY", "KUZEYBATI", "BATI", "GÜNEYBATI", "GÜNEY", "GÜNEYDOĞU"]


def pusula(vx, vy):
    return YONLER[round(math.degrees(math.atan2(vy, vx)) / 45) % 8]


def hat_geo(h):
    """p1, p2, n (bakis birim vektoru), r (bakana gore sag), uzunluk."""
    p1, p2 = h["p1"], h["p2"]
    nx, ny = h["yon"]
    L = math.hypot(nx, ny)
    n = (nx / L, ny / L)
    r = (n[1], -n[0])
    return p1, p2, n, r


def hat_basligi(h):
    if h["tur"] == "kesit":
        return f"{h['ad']}-{h['ad']} KESİTİ"
    p1, p2, n, r = hat_geo(h)
    return f"{pusula(-n[0], -n[1])} GÖRÜNÜŞÜ"


# ---------------------------------------------------------------- geometri
def yatay_mi(f):
    zs = [p[2] for p in f["o"]]
    return max(zs) - min(zs) < 1


def vaziyet():
    s = M["vaziyet"]["olcek"]
    x0, y0, x1, y1 = M["vaziyet"]["kirp"]
    g = Gorunum(s)
    # yollar
    for pg in YOLLAR["poligonlar"]:
        g.cizgi(pg["o"], lw=0.13, renk=KOYU, dolgu="#f2f2f2", z=1, katman="YOL", delikler=pg["i"])
    # yesil alan
    yesil = [f for f in VERI["yuzler"] if f["m"] == "Yesil_Alan"][0]
    yp = [p[:2] for p in yesil["o"]]
    g.cizgi(yp, lw=0.13, renk=KOYU, dolgu="white", desen="....", z=2, katman="YESIL")
    # catilar: once cevre, sonra tasarim; ayni grupta alcaktan yuksege
    catilar = [f for f in VERI["yuzler"] if yatay_mi(f) and f["o"][0][2] > 100 and (f["m"] in TASARIM | CEVRE)]
    catilar.sort(key=lambda f: (f["m"] in TASARIM, f["o"][0][2]))
    for f in catilar:
        tas = f["m"] in TASARIM
        P = [p[:2] for p in f["o"]]
        if not any(x0 - 20000 < x < x1 + 20000 and y0 - 20000 < y < y1 + 20000 for x, y in P):
            continue
        g.cizgi(P, lw=0.35 if tas else 0.13, renk=SIYAH if tas else KOYU,
                dolgu="white" if tas else "#d9d9d9", z=5 if tas else 3,
                katman="TASARIM_CATI" if tas else "CEVRE_BINA", delikler=[[p[:2] for p in d] for d in f["i"]])
    # kotlar: tasarim catilari (gorunen en ust yuz) ve cevrede buyuk catilar
    tas_poly, etiketler = [], [box(-9000, 17800, 3000, 20800)]

    def etiket_yeri(gorunen, yz, h):
        w, hh = (len(yz) * 0.62 * h + 1.6) * s / 2, (h + 1.6) * s / 2
        ic = gorunen.buffer(-min(w, hh))
        adaylar = [ic.representative_point()] if not ic.is_empty else []
        if not ic.is_empty:
            b = ic.bounds
            adaylar += [type(adaylar[0])((b[0] + b[2]) / 2, b[1] + t * (b[3] - b[1])) for t in (0.2, 0.5, 0.8)]
        for c in adaylar:
            r = box(c.x - w, c.y - hh, c.x + w, c.y + hh)
            if gorunen.buffer(500).contains(r) and not any(r.intersects(e) for e in etiketler):
                etiketler.append(r)
                return c
        return None

    for f in sorted([f for f in catilar if f["m"] in TASARIM], key=lambda f: -f["o"][0][2]):
        P = Polygon([p[:2] for p in f["o"]])
        gorunen = P.difference(unary_union(tas_poly)) if tas_poly else P
        tas_poly.append(P)
        if gorunen.area > 15e6:
            c = etiket_yeri(gorunen, kot_yazi(f["o"][0][2]), 2.5)
            if c is not None:
                plan_kotu(g, c.x, c.y, f["o"][0][2])
    for f in catilar:
        if f["m"] in CEVRE:
            P = Polygon([p[:2] for p in f["o"]])
            c = P.representative_point()
            if P.area > 250e6 and x0 + 8000 < c.x < x1 - 8000 and y0 + 6000 < c.y < y1 - 6000:
                plan_kotu(g, c.x, c.y, f["o"][0][2], renk=GRI, h=2.0)
    # avlu kotu ve mekan yazisi
    plan_kotu(g, -1500, -17000, 0)
    etiketler.append(box(-6000, -19000, 3000, -15000))
    g.yazi(-3000, 19300, "YEŞİL ALAN", h=3.5, katman="YAZI")
    # olculer: yesil alan kenarlari (guney ve bati)
    pts = sorted(yp, key=lambda p: p[1])
    guney = sorted(pts[:2], key=lambda p: p[0])
    kuzey = sorted(pts[2:], key=lambda p: p[0])
    olcu(g, guney[0], guney[1], -5000)
    olcu(g, kuzey[0], guney[0], -5000)
    # kesit hatlari (gorunus hatlari vaziyette gosterilmez)
    for h in M["hatlar"]:
        if h["tur"] != "kesit":
            continue
        ad = h["ad"]
        p, q, yon, _ = hat_geo(h)
        L = math.hypot(q[0] - p[0], q[1] - p[1])
        e = ((q[0] - p[0]) / L, (q[1] - p[1]) / L)
        g.cizgi([p, q], lw=0.18, ls="-.", z=12, katman="KESIT_HATTI")
        for u, sg in ((p, 1), (q, -1)):
            ic = (e[0] * sg * 6 * s, e[1] * sg * 6 * s)
            g.cizgi([u, (u[0] + ic[0], u[1] + ic[1])], lw=0.7, z=12, katman="KESIT_HATTI")
            uc = (u[0] + yon[0] * 5 * s, u[1] + yon[1] * 5 * s)
            g.cizgi([u, uc], lw=0.25, z=12, katman="KESIT_HATTI")
            dik = (yon[1] * 1.2 * s, -yon[0] * 1.2 * s)
            g.cizgi([uc, (uc[0] - yon[0] * 2.4 * s + dik[0], uc[1] - yon[1] * 2.4 * s + dik[1]),
                     (uc[0] - yon[0] * 2.4 * s - dik[0], uc[1] - yon[1] * 2.4 * s - dik[1])],
                    lw=0.13, kapali=True, dolgu=SIYAH, z=12, katman="KESIT_HATTI")
            g.yazi(u[0] - e[0] * sg * 3.2 * s, u[1] - e[1] * sg * 3.2 * s, ad, h=3.5, kalin=True, z=13,
                   katman="KESIT_HATTI")

    fig, kg = pafta("VAZİYET PLANI", f"1/{s}", "V-01")
    ax = gorunum_ekseni(fig, 15, 50, (x1 - x0) / s, (y1 - y0) / s, x0, y0, s)
    g.mpl(ax)
    baslik(kg, 15, 15, "VAZİYET PLANI", f"1/{s}")
    kuzey_oku(kg, 345, 250)
    olcek_cubugu(kg, 320, 222, s, [0, 5, 10, 20, 40])
    lejant(kg, 320, 205)
    kg.text(320, 60, "Notlar:\n- Kotlar m, ±0.00 = zemin üstü.\n- Ölçüler cm.\n- Kuzey yönü varsayımdır\n  (model +Y ekseni).\n"
            "- Kaynak: kullanıcının\n  SketchUp modeli.", fontsize=2.2 / 0.72 * PT, va="bottom", linespacing=1.5)
    g.dxf(os.path.join(CIKTI, "vaziyet_1-500.dxf"))
    return fig


def lejant(kg, x, y):
    ogeler = [("white", SIYAH, 0.35, None, "Tasarım binası"), ("#d9d9d9", KOYU, 0.13, None, "Mevcut bina"),
              ("white", KOYU, 0.13, "....", "Yeşil alan"), ("#f2f2f2", KOYU, 0.13, None, "Yol")]
    for i, (fc, ec, lw, ht, ad) in enumerate(ogeler):
        yy = y - i * 7
        kg.add_patch(plt.Rectangle((x, yy), 8, 4.5, facecolor=fc, edgecolor=ec, lw=lw * PT, hatch=ht))
        kg.text(x + 11, yy + 2.2, ad, fontsize=2.5 / 0.72 * PT, va="center")


# ---------------------------------------------------------------- kesit / gorunus
EKSEN = {"x": 0, "y": 1}


def kirp_yarim(pts, i, c, sgn):
    """Sutherland-Hodgman: sgn*(p[i]-c) >= 0 tarafini birakir."""
    out = []
    n = len(pts)
    for k in range(n):
        a, b = pts[k], pts[(k + 1) % n]
        da, db = sgn * (a[i] - c), sgn * (b[i] - c)
        if da >= 0:
            out.append(a)
        if da * db < 0:
            t = da / (da - db)
            out.append(tuple(a[j] + t * (b[j] - a[j]) for j in range(3)))
    return out


def kesit_gorunus(h, s):
    """Herhangi acidaki hat: model yerel cerceveye (yatay=sag yon, derinlik=bakis yonu, z) donusturulur."""
    kesit = h["tur"] == "kesit"
    ad = h["ad"]
    p1, p2, n, r = hat_geo(h)
    T = lambda p: ((p[0] - p1[0]) * r[0] + (p[1] - p1[1]) * r[1],
                   (p[0] - p1[0]) * n[0] + (p[1] - p1[1]) * n[1], p[2])
    i, j, c, sgn = 1, 0, 0.5, 1
    a, b = sorted((0.0, (p2[0] - p1[0]) * r[0] + (p2[1] - p1[1]) * r[1]))
    h["_ab"] = (a, b)
    H = lambda p: p[0]
    g = Gorunum(s)
    yuzler = [dict(f, o=[T(p) for p in f["o"]], i=[[T(p) for p in d] for d in f["i"]])
              for f in VERI["yuzler"] if f["m"] in TASARIM | CEVRE]
    # kesilen
    kesit_seg = {"t": [], "c": []}
    if kesit:
        for f in yuzler:
            for halka in [f["o"]] + f["i"]:
                pts = []
                for q in range(len(halka)):
                    p1, p2 = halka[q], halka[(q + 1) % len(halka)]
                    d1, d2 = p1[i] - c, p2[i] - c
                    if d1 * d2 < 0:
                        t = d1 / (d1 - d2)
                        pts.append((H(p1) + t * (H(p2) - H(p1)), p1[2] + t * (p2[2] - p1[2])))
                if len(pts) >= 2:
                    ax_ = 0 if (max(p[0] for p in pts) - min(p[0] for p in pts)) > (
                        max(p[1] for p in pts) - min(p[1] for p in pts)) else 1
                    pts.sort(key=lambda p: p[ax_])
                    for q in range(0, len(pts) - 1, 2):
                        kesit_seg["t" if f["m"] in TASARIM else "c"].append(
                            ((round(pts[q][0]), round(pts[q][1])), (round(pts[q + 1][0]), round(pts[q + 1][1]))))
    # gorunen (bakis yonundeki yuzler, ressam algoritmasi)
    gorunen = []
    for f in yuzler:
        if yatay_mi(f):
            continue
        P = kirp_yarim([tuple(p) for p in f["o"]], i, c, sgn)
        if len(P) < 3:
            continue
        izd = [(H(p), p[2]) for p in P]
        hs = [p[0] for p in izd]
        if max(hs) < a - 5000 or min(hs) > b + 5000:
            continue
        pg = Polygon(izd)
        if not pg.is_valid or pg.area < 2e5:
            continue
        pg = pg.intersection(box(a, -1e6, b, 1e6))
        if pg.is_empty or pg.area < 2e5 or pg.geom_type != "Polygon":
            continue
        izd = list(pg.exterior.coords)[:-1]
        derinlik = sum(sgn * (p[i] - c) for p in P) / len(P)
        if derinlik > 90000:
            continue
        gorunen.append((derinlik, f["m"] in TASARIM, izd))
    gorunen.sort(key=lambda t: -t[0])
    for d, tas, izd in gorunen:
        yakin = d < 25000
        if tas:
            lw, renk = (0.25, SIYAH) if yakin else (0.18, KOYU)
        else:
            lw, renk = (0.18, KOYU) if yakin else (0.09, GRI)
        g.cizgi(izd, lw=lw, renk=renk, kapali=True, dolgu="white", z=3,
                katman="GORUNEN_TASARIM" if tas else "GORUNEN_CEVRE")
    # kesilen poche
    for tur, renk_d in (("c", ACIK), ("t", SIYAH)):
        seg = kesit_seg[tur]
        if not seg:
            continue
        polys = list(polygonize(unary_union(MultiLineString(seg))))
        for pg in polys:
            pg = pg.intersection(box(a, -1e6, b, 1e6))
            if pg.is_empty or pg.area < 1e4 or pg.geom_type != "Polygon":
                continue
            g.cizgi(list(pg.exterior.coords)[:-1], lw=0.5, renk=SIYAH, dolgu=renk_d, z=8,
                    katman="KESILEN_TASARIM" if tur == "t" else "KESILEN_CEVRE")
    # zemin
    g.cizgi([(a, -1500), (b, -1500), (b, 0), (a, 0)], lw=0, dolgu="white", desen="////", renk=GRI, z=2,
            katman="ZEMIN")
    g.cizgi([(a, 0), (b, 0)], lw=0.5, z=9, katman="ZEMIN")
    # kotlar: tasarim kutlelerinin seviyeleri, solda bir kot sutunu
    tas_iz = [izd for d, tas, izd in gorunen if tas and d < 40000]
    if kesit:
        tas_iz += [list(pg.exterior.coords) for pg in polygonize(unary_union(MultiLineString(kesit_seg["t"])))
                   ] if kesit_seg["t"] else []
    seviyeler = sorted({round(max(p[1] for p in iz) / 10) * 10 for iz in tas_iz})
    tsol = min(min(p[0] for p in iz) for iz in tas_iz) if tas_iz else a
    kx = a - 1500
    onceki = -1e9
    for z in [0] + [z for z in seviyeler if z > 100]:
        kay = 3.6 if z - onceki < 800 else 0
        kesit_kotu(g, kx, z, z, cizgi_bas=tsol, yazi_kay=kay)
        onceki = z
    # yonler
    g.yazi(a + 1000, -3500, pusula(-r[0], -r[1]), h=2.0, ha="left", renk=GRI)
    g.yazi(b - 1000, -3500, pusula(r[0], r[1]), h=2.0, ha="right", renk=GRI)
    dosya = f"{'kesit' if kesit else 'gorunus'}_{ad}_1-{s}.dxf".lower()
    g.dxf(os.path.join(CIKTI, dosya))
    return g


def kesit_paftasi(hatlar, gorunumler, cizim_adi, no, s):
    fig, kg = pafta(cizim_adi, f"1/{s}", no)
    for n, (k, g) in enumerate(zip(hatlar, gorunumler)):
        ad = hat_basligi(k)
        a, b = k["_ab"]
        py = 168 - n * 118
        ax = gorunum_ekseni(fig, 18, py + 8, (b - a + 12000) / s, 22000 / s, a - 12000, -5000, s)
        g.mpl(ax)
        baslik(kg, 18, py, ad, f"1/{s}")
    kuzey_oku(kg, 395, 268, r=5)
    olcek_cubugu(kg, 330, 52, s, [0, 1, 2, 5, 10])
    return fig


def anahtar_plan(kg, x, y, w, vurgu):
    """Sag ustte kucuk anahtar plan: tasarim binalari ve kesit/gorunus hatti."""
    ax = kg.figure.add_axes([x / 420, y / 297, w / 420, w / 297])
    ax.set_xlim(-35000, 35000)
    ax.set_ylim(-35000, 35000)
    ax.set_aspect("equal")
    ax.axis("off")
    for f in VERI["yuzler"]:
        if yatay_mi(f) and f["o"][0][2] > 100 and f["m"] in TASARIM | CEVRE:
            P = [p[:2] for p in f["o"]]
            ax.add_patch(plt.Polygon(P, closed=True, facecolor="#d9d9d9" if f["m"] in CEVRE else "white",
                                     edgecolor=SIYAH if f["m"] in TASARIM else GRI, lw=0.13 * PT))
    for k in vurgu:
        p, q, yon, _ = hat_geo(k)
        ax.plot([p[0], q[0]], [p[1], q[1]], color=SIYAH, lw=0.35 * PT, ls="-.")
        m = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
        ax.annotate("", xy=(m[0] + yon[0] * 6000, m[1] + yon[1] * 6000), xytext=m,
                    arrowprops=dict(arrowstyle="-|>", lw=0.3, color=SIYAH))
        ax.text(p[0], p[1], " " + k["ad"], fontsize=2.0 / 0.72 * PT)
    xs = [c for k in vurgu for c in (k["p1"][0], k["p2"][0])] + [-35000, 35000]
    ys = [c for k in vurgu for c in (k["p1"][1], k["p2"][1])] + [-35000, 35000]
    yar = max(max(xs) - min(xs), max(ys) - min(ys)) / 2 + 3000
    cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    ax.set_xlim(cx - yar, cx + yar)
    ax.set_ylim(cy - yar, cy + yar)
    kg.text(x + w / 2, y - 3, "ANAHTAR PLAN", fontsize=2.0 / 0.72 * PT, ha="center", color=GRI)


def main():
    sayfalar = [("pafta_V-01_vaziyet", vaziyet())]
    for tur, kod, ad in (("kesit", "K", "KESİTLER"), ("gorunus", "G", "GÖRÜNÜŞLER")):
        hs = [h for h in M["hatlar"] if h["tur"] == tur]
        for no, i in enumerate(range(0, len(hs), 2), 1):
            cift = hs[i:i + 2]
            L = max(math.hypot(h["p2"][0] - h["p1"][0], h["p2"][1] - h["p1"][1]) for h in cift)
            s = 200 if L <= 50000 else 500 if L <= 125000 else 1000
            gs = [kesit_gorunus(h, s) for h in cift]
            fig = kesit_paftasi(cift, gs, ad if tur == "gorunus" else "KESİTLER " + ", ".join(
                f"{h['ad']}-{h['ad']}" for h in cift), f"{kod}-{no:02d}", s)
            anahtar_plan(fig.axes[0], 338, 200, 58, cift)
            sayfalar.append((f"pafta_{kod}-{no:02d}_{tur}", fig))
    with PdfPages(os.path.join(CIKTI, "paftalar.pdf")) as pdf:
        for ad, fig in sayfalar:
            pdf.savefig(fig)
            fig.savefig(os.path.join(CIKTI, ad + ".png"), dpi=150)
            plt.close(fig)
    print("tamam:", CIKTI)


if __name__ == "__main__":
    main()
