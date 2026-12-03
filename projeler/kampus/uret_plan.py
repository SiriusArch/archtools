"""kampus: zemin kat plani 1/100 (A1) — model.json "yerlesim" + "arazi" bolumlerinden.

Kullanim: python3 yerlesim.py && python3 uret_plan.py v3
Cikti   : cikti/<surum>/plan_1-100.pdf, pafta_P-02_zemin_kat.png, plan_zemin_kat.dxf, mekan_listesi.json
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
from matplotlib.patches import Arc, Circle, Polygon as MPoly, Rectangle
from shapely import affinity
from shapely.geometry import LineString, MultiLineString, Point, Polygon, box, shape
from shapely.ops import nearest_points, polygonize, unary_union

KOK = os.path.dirname(os.path.abspath(__file__))
SURUM = sys.argv[1] if len(sys.argv) > 1 else "v3"
CIKTI = os.path.join(KOK, "cikti", SURUM)
os.makedirs(CIKTI, exist_ok=True)
MODEL = json.load(open(os.path.join(KOK, "model.json"), encoding="utf-8"))
PROG = json.load(open(os.path.join(KOK, "program.json"), encoding="utf-8"))
ARAZI = json.load(open(os.path.join(KOK, "kaynak", "arazi_yerel.json"), encoding="utf-8"))
Y = MODEL["yerlesim"]
AR = MODEL["arazi"]

PT = 72 / 25.4
f = lambda mm: mm / 0.72 * PT
plt.rcParams["font.family"] = "DejaVu Sans"
plt.rcParams["pdf.fonttype"] = 42
plt.rcParams["hatch.linewidth"] = 0.25
SIYAH, GRI, ACIK, TEF = "#000000", "#8c8c8c", "#d9d9d9", "#9a9a9a"
TARIH = "03.12.2026"
OLCEK = 100
DIS, DERZ = Y["dis_duvar"], Y["derz"]

# ------------------------------------------------------------------ geometri
PAV = [Polygon(p["poly"]) for p in Y["pavyonlar"]]
U = unary_union(PAV)
dis_bant = U.difference(U.buffer(-DIS, join_style=2))
tum_kenar = unary_union([p.boundary for p in PAV])
derz_cizgi = tum_kenar.difference(U.boundary.buffer(5))
derz_bant = derz_cizgi.buffer(DERZ / 2, cap_style=2)
bolme_bant = []
cam_cizgi, sanal_cizgi = [], []
for b in Y["bolmeler"]:
    ls = LineString(b["p"])
    if b["tip"] == "duvar":
        bolme_bant.append(ls.buffer(b["k"] / 2, cap_style=3, join_style=2))
    elif b["tip"] == "cam":
        cam_cizgi.append(ls)
    else:
        sanal_cizgi.append(ls)
W = unary_union([dis_bant, derz_bant] + bolme_bant).intersection(U)

# duvar eksen parcalari (kapi/pencere yonu icin)
SEG = []
for p in PAV:
    cs = list(p.exterior.coords)
    SEG += [LineString([a, b]) for a, b in zip(cs, cs[1:])]
for b in Y["bolmeler"]:
    if b["tip"] != "sanal":
        cs = b["p"]
        SEG += [LineString([a, c]) for a, c in zip(cs, cs[1:])]


def yon(p):
    pt = Point(p)
    s = min(SEG, key=lambda s: s.distance(pt))
    (x0, y0), (x1, y1) = s.coords[0], s.coords[-1]
    L = math.hypot(x1 - x0, y1 - y0)
    return (x1 - x0) / L, (y1 - y0) / L, s


def aciklik(p, w, derin=900):
    tx, ty, _ = yon(p)
    nx, ny = -ty, tx
    x, y = p
    return Polygon([(x - tx * w / 2 - nx * derin / 2, y - ty * w / 2 - ny * derin / 2),
                    (x + tx * w / 2 - nx * derin / 2, y + ty * w / 2 - ny * derin / 2),
                    (x + tx * w / 2 + nx * derin / 2, y + ty * w / 2 + ny * derin / 2),
                    (x - tx * w / 2 + nx * derin / 2, y - ty * w / 2 + ny * derin / 2)])


ACIK = unary_union([aciklik(k["p"], k["w"]) for k in Y["kapilar"]] +
                   [aciklik(p["p"], p["w"]) for p in Y["pencereler"]])
W_kesik = W.difference(ACIK)
ZEMIN = U.difference(W)

# mekan yuzleri
uzat = []
for b in Y["bolmeler"]:
    cs = b["p"]
    for a, c in zip(cs, cs[1:]):
        dx, dy = c[0] - a[0], c[1] - a[1]
        L = math.hypot(dx, dy)
        e = 380 / L
        uzat.append(LineString([(a[0] - dx * e, a[1] - dy * e), (c[0] + dx * e, c[1] + dy * e)]))
yuzler = [y for y in polygonize(unary_union([tum_kenar] + uzat)) if U.buffer(1).contains(y.representative_point())]
MEKAN = []
for mk in Y["mekanlar"]:
    pt = Point(mk["p"])
    yz = [y for y in yuzler if y.contains(pt)]
    if not yz:
        print("UYARI mekan yuzu yok:", mk["ad"], mk["p"])
        continue
    net = yz[0].intersection(ZEMIN)
    MEKAN.append({**mk, "alan": net.area / 1e6, "poly": net})

# ------------------------------------------------------------------ cizim yardimcilari
OX, OY = 268, 296


def T(x, y):
    return OX + x / OLCEK, OY + y / OLCEK


def poly_ciz(kg, g, **kw):
    """Delikli poligonu tek PathPatch olarak cizer (delikler gercekten bos)."""
    from matplotlib.path import Path
    from matplotlib.patches import PathPatch
    kw.pop("ic_renk", None)
    for p in getattr(g, "geoms", [g]):
        if p.is_empty or p.geom_type != "Polygon":
            continue
        verts, codes = [], []
        for ring in [p.exterior] + list(p.interiors):
            cs = [T(x, y) for x, y in ring.coords]
            verts += cs
            codes += [Path.MOVETO] + [Path.LINETO] * (len(cs) - 2) + [Path.CLOSEPOLY]
        kg.add_patch(PathPatch(Path(verts, codes), **kw))


def cizgi_ciz(kg, g, **kw):
    for l in getattr(g, "geoms", [g]):
        if l.is_empty:
            continue
        if l.geom_type == "Polygon":
            l = l.exterior
        xs, ys = zip(*[T(x, y) for x, y in l.coords])
        kg.plot(xs, ys, **kw)


def dondur_dik(c, w, h, a):
    r = box(c[0] - w / 2, c[1] - h / 2, c[0] + w / 2, c[1] + h / 2)
    return affinity.rotate(r, a, origin=tuple(c)) if a else r


# ------------------------------------------------------------------ pafta
def pafta_kur():
    fig = plt.figure(figsize=(841 / 25.4, 594 / 25.4))
    kg = fig.add_axes([0, 0, 1, 1])
    kg.set_xlim(0, 841)
    kg.set_ylim(0, 594)
    kg.axis("off")
    kg.add_patch(Rectangle((10, 10), 821, 574, fill=False, lw=0.7 * PT))
    x0, y0, w, h = 631, 10, 200, 40
    kg.add_patch(Rectangle((x0, y0), w, h, fill=False, lw=0.35 * PT))
    for yy in (y0 + 13, y0 + 26):
        kg.plot([x0, x0 + w], [yy, yy], color=SIYAH, lw=0.13 * PT)
    kg.plot([x0 + 70, x0 + 70], [y0, y0 + 13], color=SIYAH, lw=0.13 * PT)
    kg.plot([x0 + 135, x0 + 135], [y0, y0 + 13], color=SIYAH, lw=0.13 * PT)
    for x, y, e, d, k in ((x0, y0 + 26, "PROJE", PROG["proje"].upper(), True),
                          (x0, y0 + 13, "ÇİZİM", "ZEMİN KAT PLANI", True),
                          (x0, y0, "PAFTA NO", "P-02", False), (x0 + 70, y0, "ÖLÇEK", "1/100", False),
                          (x0 + 135, y0, "TARİH / SÜRÜM", f"{TARIH} · {SURUM}", False)):
        kg.text(x + 2.5, y + 9, e, fontsize=f(1.8), color=GRI, va="bottom")
        kg.text(x + 2.5, y + 2.5, d, fontsize=f(3.2), va="bottom", fontweight="bold" if k else "normal")
    return fig, kg


def cevre(kg):
    pen = box(-21500, -25800, 21500, 25800)
    yol = shape(ARAZI["yollar"]).intersection(pen)
    poly_ciz(kg, pen.difference(yol), facecolor="#f1f1f1", edgecolor="none", zorder=0)
    for b in ARAZI["binalar"]:
        g = Polygon(b["poly"]).intersection(pen)
        if not g.is_empty:
            poly_ciz(kg, g, facecolor="#dcdcdc", edgecolor="#9a9a9a", lw=0.13 * PT, hatch="////", zorder=1)
    ak = AR["sokak_akslari"]
    st = dict(color="#8a8a8a", lw=0.13 * PT, ls=(0, (12, 3, 1.5, 3)), zorder=2)
    for x in (ak["bati"], ak["dogu"]):
        kg.plot(*zip(T(x, -25800), T(x, 25800)), **st)
    for y in (ak["kuzey"], ak["guney"]):
        kg.plot(*zip(T(-21500, y), T(21500, y)), **st)
    # parsel siniri (cizgi-iki nokta)
    pr = Polygon(AR["parsel"])
    cizgi_ciz(kg, pr.exterior, color=SIYAH, lw=0.35 * PT, ls=(0, (10, 2, 1, 2, 1, 2)), zorder=3)
    lbl = dict(fontsize=f(2.4), color="#555", ha="center", va="center", zorder=3)
    kg.text(*T(ak["bati"] - 1700, 9000), "BATI SOKAĞI", rotation=90, **lbl)
    kg.text(*T(ak["dogu"] + 1700, 9000), "DOĞU SOKAĞI", rotation=90, **lbl)
    kg.text(*T(-9000, ak["kuzey"] + 1300), "KUZEY CADDESİ", **lbl)
    kg.text(*T(-9000, ak["guney"] - 1300), "GÜNEY CADDESİ", **lbl)


def dis_mekan(kg):
    A = Y["acik"]
    av = Polygon(A["avlu"])
    poly_ciz(kg, av, facecolor="white", edgecolor="none", zorder=4)
    # avlu dosemesi: 1.20 m kare izgara
    for x in range(-6000, 5400, 1200):
        cizgi_ciz(kg, LineString([(x, -10000), (x, 11000)]).intersection(av), color="#d4d4d4", lw=0.1 * PT, zorder=4)
    for y in range(-9600, 11100, 1200):
        cizgi_ciz(kg, LineString([(-6500, y), (5400, y)]).intersection(av), color="#d4d4d4", lw=0.1 * PT, zorder=4)
    gc = Polygon(A["gecit"])
    poly_ciz(kg, gc, facecolor="white", edgecolor="none", zorder=4)
    for y in range(11100, 19700, 600):
        cizgi_ciz(kg, LineString([(1800, y), (5400, y)]), color="#d4d4d4", lw=0.1 * PT, zorder=4)
    pk = Polygon(A["park"])
    poly_ciz(kg, pk, facecolor="#f7f7f7", edgecolor=SIYAH, lw=0.25 * PT, hatch="..", zorder=4)
    # cit direkleri
    L = pk.exterior.length
    for s in range(0, int(L), 1500):
        p = pk.exterior.interpolate(s)
        kg.add_patch(Rectangle(T(p.x - 60, p.y - 60), 1.2, 1.2, facecolor=SIYAH, zorder=5))
    # parseldeki diger acik alanlar (plazalar) acik doseme
    pr = Polygon(AR["parsel"])
    plz = pr.difference(U).difference(av).difference(gc).difference(pk)
    poly_ciz(kg, plz, facecolor="white", edgecolor="none", zorder=3)
    # galeriler (ustte saçak: kesik) + kolonlar
    for g in A["galeri"]:
        gp = LineString(g)
        cizgi_ciz(kg, gp, color=SIYAH, lw=0.18 * PT, ls=(0, (4, 2)), zorder=8)
    for c in [(-3900, -6000), (-3900, -2000), (-3900, 2000), (-3600, -6800), (0, -6330), (2400, -6000),
              (5400, -7000)]:
        kg.add_patch(Rectangle(T(c[0] - 100, c[1] - 100), 2, 2, facecolor=SIYAH, zorder=9))


def tefris_ciz(kg):
    for t in Y["tefris"]:
        if t["t"] == "dik":
            g = dondur_dik(t["c"], t["w"], t["h"], t.get("a", 0))
            renk = {"islak": "white", "sergi": "#cfcfcf", "oyun": "white"}.get(t["tip"], "#ececec")
            poly_ciz(kg, g, facecolor=renk, edgecolor=TEF, lw=0.13 * PT, zorder=6)
            if t["tip"] == "ranza":
                c = g.exterior.coords
                kg.plot(*zip(T(*c[0]), T(*c[2])), color=TEF, lw=0.1 * PT, zorder=6)
                kg.plot(*zip(T(*c[1]), T(*c[3])), color=TEF, lw=0.1 * PT, zorder=6)
            if t["tip"] == "tezgah":
                kg.plot(*zip(*[T(*q) for q in list(g.exterior.coords)]), color=TEF, lw=0.13 * PT, zorder=6)
        elif t["t"] == "daire":
            kg.add_patch(Circle(T(*t["c"]), t["r"] / OLCEK, facecolor="#ececec" if t["tip"] != "oyun" else "white",
                                edgecolor=TEF, lw=0.13 * PT, zorder=6))
        elif t["t"] == "cizgi":
            kg.plot(*zip(*[T(*q) for q in t["p"]]), color="#555", lw=0.35 * PT, zorder=6)
        elif t["t"] == "agac":
            kg.add_patch(Circle(T(*t["c"]), t["r"] / OLCEK, facecolor="none", edgecolor="#777", lw=0.18 * PT,
                                zorder=7))
            kg.add_patch(Circle(T(*t["c"]), 0.6, facecolor="#777", edgecolor="none", zorder=7))
            for k in range(8):
                a = k * math.pi / 4
                r = t["r"] / OLCEK
                x, y = T(*t["c"])
                kg.plot([x + 0.35 * r * math.cos(a), x + 0.8 * r * math.cos(a)],
                        [y + 0.35 * r * math.sin(a), y + 0.8 * r * math.sin(a)], color="#aaa", lw=0.1 * PT, zorder=7)
        elif t["t"] == "donme":
            kg.add_patch(Circle(T(*t["c"]), t["r"] / OLCEK, facecolor="none", edgecolor="#aaa", lw=0.13 * PT,
                                ls=(0, (2, 1.5)), zorder=6))
        elif t["t"] == "sft":
            poly_ciz(kg, Polygon(t["p"]), facecolor="white", edgecolor=SIYAH, lw=0.13 * PT, hatch="xxxx", zorder=6)


def kapilar_ciz(kg):
    for k in Y["kapilar"]:
        tx, ty, _ = yon(k["p"])
        nx, ny = -ty, tx
        sx, sy = k["sw"][0] - k["p"][0], k["sw"][1] - k["p"][1]
        if sx * nx + sy * ny < 0:
            nx, ny = -nx, -ny
        x, y, w = k["p"][0], k["p"][1], k["w"]
        if k["tip"] == "bosluk":
            continue
        kanatlar = [(-1, w)] if k["tip"] == "tek" else [(-1, w / 2), (1, w / 2)]
        if k["tip"] == "tek" and k.get("mentese") == "+":
            kanatlar = [(1, w)]
        for s, kw_ in kanatlar:
            hx, hy = x + s * tx * w / 2, y + s * ty * w / 2
            ex, ey = hx + nx * kw_, hy + ny * kw_
            kg.plot(*zip(T(hx, hy), T(ex, ey)), color=SIYAH, lw=0.25 * PT, zorder=12)
            a_n = math.degrees(math.atan2(ny, nx))
            a_t = math.degrees(math.atan2(-s * ty, -s * tx))
            d = (a_t - a_n) % 360
            t1, t2 = (a_n, a_t) if d <= 180 else (a_t, a_n)
            kg.add_patch(Arc(T(hx, hy), 2 * kw_ / OLCEK, 2 * kw_ / OLCEK, theta1=t1, theta2=t2, color=SIYAH,
                             lw=0.13 * PT, zorder=12))


def pencereler_ciz(kg):
    for p in Y["pencereler"]:
        tx, ty, s = yon(p["p"])
        nx, ny = -ty, tx
        x, y, w = p["p"][0], p["p"][1], p["w"]
        # duvar kalinligi: dis duvar ya da derz
        k = DIS
        for d in (-k / 2 + 40, 0 - 25, 25, k / 2 - 40):
            pass
        # pencere ekseni pavyon sinirinda: duvar icte; dis yuz cizgisi + cam ciftli
        ic = 1 if U.contains(Point(x + nx * 200, y + ny * 200)) else -1
        for off, lw in ((0, 0.13), (ic * DIS, 0.13), (ic * DIS * 0.45, 0.25), (ic * DIS * 0.55, 0.25)):
            a = (x - tx * w / 2 + nx * off, y - ty * w / 2 + ny * off)
            b = (x + tx * w / 2 + nx * off, y + ty * w / 2 + ny * off)
            kg.plot(*zip(T(*a), T(*b)), color=SIYAH, lw=lw * PT, zorder=12)


def mekan_etiket(kg):
    for m in MEKAN:
        x, y = T(*m["p"])
        if m["kucuk"]:
            kg.text(x, y, m["ad"], fontsize=f(1.6), ha="center", va="center", color="#333", zorder=14)
            continue
        kg.text(x, y + 1.6, m["ad"], fontsize=f(3.0), ha="center", va="bottom", fontweight="bold", zorder=14,
                bbox=dict(facecolor="white", edgecolor="none", pad=0.4, alpha=0.85))
        kg.text(x, y - 0.4, f"{m['alan']:.2f} m²", fontsize=f(2.2), ha="center", va="top", zorder=14,
                bbox=dict(facecolor="white", edgecolor="none", pad=0.3, alpha=0.85))
    for e in Y["etiketler"]:
        x, y = T(*e["p"])
        top = sum(m["alan"] for m in MEKAN if m["kod"] == e["kod"])
        kg.text(x, y, f"WC ÇEKİRDEĞİ {top:.1f} m²", fontsize=f(1.7), ha="center", va="center", color="#333",
                zorder=14, style="italic")
    # dis mekan adlari
    for ad, p, alt in (("AVLU", (300, -1000), "-0.05"), ("ÇOCUK PARKI", (9800, 14200), f"{Polygon(Y['acik']['park']).area / 1e6:.0f} m²"),
                       ("GEÇİT", (3600, 16300), ""), ("GİRİŞ MEYDANI", (-11800, -16900), ""),
                       ("TERAS", (13300, -18700), "")):
        x, y = T(*p)
        kg.text(x, y, ad, fontsize=f(2.6), ha="center", va="center", fontweight="bold", color="#444", zorder=14,
                rotation=90 if ad == "GEÇİT" else 0)
        if alt and ad != "AVLU":
            kg.text(x, y - 3.2, alt, fontsize=f(2.0), ha="center", va="center", color="#444", zorder=14)
    # giris oklari
    for g in AR["girisler"]:
        ux, uy = g["yon"]
        gx, gy = g["x"], g["y"]
        k = g["kademe"]
        a = T(gx + ux * 4200, gy + uy * 4200)
        b = T(gx - ux * 300, gy - uy * 300)
        kg.annotate("", xy=b, xytext=a, arrowprops=dict(arrowstyle="-|>", lw=[1.4, 1.0, 0.7, 0.5][k - 1] * PT,
                                                        color=SIYAH, mutation_scale=[16, 13, 10, 8][k - 1]),
                    zorder=15)
        tx, ty = T(gx + ux * 5200, gy + uy * 5200)
        kg.add_patch(Circle((tx, ty), 4.2, facecolor="white", edgecolor=SIYAH, lw=0.35 * PT, zorder=15))
        kg.text(tx, ty, g["ad"], fontsize=f(2.6), ha="center", va="center", fontweight="bold", zorder=16)


def kot(kg, p, z, tip):
    x, y = T(*p)
    kg.text(x, y, z, fontsize=f(2.0), ha="center", va="center", zorder=16,
            bbox=dict(facecolor="white", edgecolor=SIYAH, lw=0.18 * PT, pad=0.8, boxstyle="square"))


def olcu_zinciri(kg, eksen, sabit, degerler, ofs, yazi=True):
    """eksen 'x': yatay zincir y=sabit+ofs; 'y': dusey zincir x=sabit+ofs. degerler mm (yerel)."""
    d = sorted(set(round(v) for v in degerler))
    if len(d) < 2:
        return
    lw = 0.13 * PT
    for v in d:
        if eksen == "x":
            a, b = T(v, sabit + ofs - 250 * math.copysign(1, ofs)), T(v, sabit + ofs + 250 * math.copysign(1, ofs))
            kg.plot([a[0], b[0]], [a[1], b[1]], color=SIYAH, lw=lw, zorder=13)
            c = T(v, sabit + ofs)
        else:
            a, b = T(sabit + ofs - 250 * math.copysign(1, ofs), v), T(sabit + ofs + 250 * math.copysign(1, ofs), v)
            kg.plot([a[0], b[0]], [a[1], b[1]], color=SIYAH, lw=lw, zorder=13)
            c = T(sabit + ofs, v)
        kg.plot([c[0] - 0.9, c[0] + 0.9], [c[1] - 0.9, c[1] + 0.9], color=SIYAH, lw=0.4 * PT, zorder=13)
    if eksen == "x":
        kg.plot(*zip(T(d[0], sabit + ofs), T(d[-1], sabit + ofs)), color=SIYAH, lw=lw, zorder=13)
    else:
        kg.plot(*zip(T(sabit + ofs, d[0]), T(sabit + ofs, d[-1])), color=SIYAH, lw=lw, zorder=13)
    if not yazi:
        return
    for a, b in zip(d, d[1:]):
        m = (a + b) / 2
        s = f"{(b - a) / 10:.0f}" if (b - a) % 10 == 0 else f"{(b - a) / 10:.1f}"
        if b - a < 450:
            continue
        if eksen == "x":
            x, y = T(m, sabit + ofs)
            kg.text(x, y + (0.6 if ofs > 0 else -0.6), s, fontsize=f(1.9), ha="center",
                    va="bottom" if ofs > 0 else "top", zorder=13)
        else:
            x, y = T(sabit + ofs, m)
            kg.text(x + (0.6 if ofs > 0 else -0.6), y, s, fontsize=f(1.9), ha="left" if ofs > 0 else "right",
                    va="center", rotation=90, rotation_mode="anchor", zorder=13) if False else \
                kg.text(x + (-0.6 if ofs < 0 else 0.6), y, s, fontsize=f(1.9), ha="center",
                        va="bottom" if ofs < 0 else "top", rotation=90, zorder=13)


def olculer(kg):
    k = Y["kapilar"] + [dict(p=p["p"], w=p["w"]) for p in Y["pencereler"]]
    pv = [p["poly"] for p in Y["pavyonlar"]]
    vs = [v for p in pv for v in p]
    # guney
    for kenar, eksen, sabit, ofs0 in (("g", "x", -20000, -1), ("k", "x", 20000, 1), ("b", "y", -15000, -1),
                                      ("d", "y", 15000, 1)):
        yuz = sabit - math.copysign(DIS, ofs0)  # dis yuz
        if eksen == "x":
            ust = [v[0] for v in vs if abs(v[1] - yuz) < 2]
            ac = [x for o in k if abs(o["p"][1] - yuz) < 200 for x in (o["p"][0] - o["w"] / 2, o["p"][0] + o["w"] / 2)]
            uc = [U.bounds[0], U.bounds[2]]
        else:
            ust = [v[1] for v in vs if abs(v[0] - yuz) < 2]
            ac = [x for o in k if abs(o["p"][0] - yuz) < 200 for x in (o["p"][1] - o["w"] / 2, o["p"][1] + o["w"] / 2)]
            uc = [U.bounds[1], U.bounds[3]]
        olcu_zinciri(kg, eksen, sabit, ust + ac, ofs0 * 900)
        olcu_zinciri(kg, eksen, sabit, ust + uc, ofs0 * 1700)
        tp = [-15000, 15000] if eksen == "x" else [-20000, 20000]
        olcu_zinciri(kg, eksen, sabit, tp, ofs0 * 2500)
    # kosegen cepheler
    for a, b in (((-14700, -8400), (-3600, -19700)), ((8400, -19700), (14700, -13400)),
                 ((-10700, 19700), (-14700, 15700))):
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy)
        nx, ny = dy / L, -dx / L
        if U.contains(Point((a[0] + b[0]) / 2 + nx * 500, (a[1] + b[1]) / 2 + ny * 500)):
            nx, ny = -nx, -ny
        o = 1000
        p, q = (a[0] + nx * o, a[1] + ny * o), (b[0] + nx * o, b[1] + ny * o)
        kg.plot(*zip(T(*p), T(*q)), color=SIYAH, lw=0.13 * PT, zorder=13)
        for r in (p, q):
            kg.plot(*zip(T(r[0] - nx * 300, r[1] - ny * 300), T(r[0] + nx * 250, r[1] + ny * 250)), color=SIYAH,
                    lw=0.13 * PT, zorder=13)
            c = T(*r)
            kg.plot([c[0] - 0.9, c[0] + 0.9], [c[1] - 0.9, c[1] + 0.9], color=SIYAH, lw=0.4 * PT, zorder=13)
        ang = math.degrees(math.atan2(dy, dx))
        if ang > 90 or ang < -90:
            ang += 180
        m = T((p[0] + q[0]) / 2 + nx * 250, (p[1] + q[1]) / 2 + ny * 250)
        kg.text(*m, f"{L / 10:.0f}", fontsize=f(1.9), ha="center", va="center", rotation=ang, zorder=13)


AKS_X = [("1", -14550), ("2", -6300), ("3", -3600), ("4", 1800), ("5", 5400), ("6", 8400), ("7", 14550)]
AKS_Y = [("A", -19550), ("B", -8400), ("C", -3500), ("D", 4400), ("E", 11100), ("F", 19550)]


def akslar(kg):
    st = dict(color="#7a7a7a", lw=0.13 * PT, ls=(0, (14, 2, 2, 2)), zorder=2)
    for ad, x in AKS_X:
        kg.plot(*zip(T(x, -22800), T(x, 23400)), **st)
        c = T(x, 23400 + 400)
        kg.add_patch(Circle((c[0], c[1] + 4), 4, facecolor="white", edgecolor=SIYAH, lw=0.18 * PT, zorder=13))
        kg.text(c[0], c[1] + 4, ad, fontsize=f(2.6), ha="center", va="center", zorder=14)
    for ad, y in AKS_Y:
        kg.plot(*zip(T(-23000, y), T(22000, y)), **st)
        c = T(-23000 - 400, y)
        kg.add_patch(Circle((c[0] - 4, c[1]), 4, facecolor="white", edgecolor=SIYAH, lw=0.18 * PT, zorder=13))
        kg.text(c[0] - 4, c[1], ad, fontsize=f(2.6), ha="center", va="center", zorder=14)


def kuzey_oku(kg, x, y, r=9):
    a = math.radians(AR["donusum"]["aci_derece"])
    ux, uy = -math.sin(a), math.cos(a)
    px, py = uy, -ux
    kg.add_patch(Circle((x, y), r, facecolor="none", edgecolor=SIYAH, lw=0.18 * PT))
    kg.add_patch(MPoly([(x + ux * r, y + uy * r), (x - ux * r * 0.7 + px * r * 0.4, y - uy * r * 0.7 + py * r * 0.4),
                        (x, y)], closed=True, facecolor=SIYAH, lw=0))
    kg.add_patch(MPoly([(x + ux * r, y + uy * r), (x - ux * r * 0.7 - px * r * 0.4, y - uy * r * 0.7 - py * r * 0.4),
                        (x, y)], closed=True, facecolor="white", edgecolor=SIYAH, lw=0.18 * PT))
    kg.text(x + ux * (r + 3.5), y + uy * (r + 3.5), "K", fontsize=f(3.2), ha="center", va="center", fontweight="bold")


def olcek_cubugu(kg, x, y):
    k = 1000 / OLCEK
    for i, (a, b) in enumerate(((0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 10))):
        kg.add_patch(Rectangle((x + a * k, y), (b - a) * k, 1.8, facecolor=SIYAH if i % 2 == 0 else "white",
                               edgecolor=SIYAH, lw=0.13 * PT))
    for v in (0, 1, 2, 5, 10):
        kg.text(x + v * k, y - 1.5, str(v), fontsize=f(2.0), ha="center", va="top")
    kg.text(x + 10 * k + 3, y + 0.9, "m", fontsize=f(2.0), va="center")


# ------------------------------------------------------------------ sag panel
PROG_NET = {b["kod"]: b["net"] for b in PROG["birimler"]}
PROG_AD = {b["kod"]: b["ad"] for b in PROG["birimler"]}


def alan_tablosu():
    top = {}
    for m in MEKAN:
        top[m["kod"]] = top.get(m["kod"], 0) + m["alan"]
    top["A1"] = top.get("A1", 0) + top.pop("A1r", 0)
    satir = []
    for b in PROG["birimler"]:
        satir.append((b["kod"], b["pavyon"], b["ad"], b["net"], top.get(b["kod"], 0)))
    ek = [("Dh", "D · Çocuk", "Hol", 0, top.get("Dh", 0)), ("Fk", "F · Konaklama", "Koridor", 0, top.get("Fk", 0)),
          ("Fd", "F · Konaklama", "Dolap", 0, top.get("Fd", 0))]
    return satir, ek, top


def sag_panel(kg):
    x0 = 512
    kg.text(x0, 562, "ZEMİN KAT PLANI", fontsize=f(6.5), fontweight="bold", va="bottom")
    kg.plot([x0, x0 + 110], [559, 559], color=SIYAH, lw=0.5 * PT)
    kg.text(x0, 551, "1/100 · tek katlı, modüler (3.60 m yapı / 0.60 m planlama modülü), geniş açılı pavyonlar",
            fontsize=f(2.4), color=GRI, va="bottom")
    satir, ek, top = alan_tablosu()
    y = 536
    kg.text(x0, y, "MEKÂN LİSTESİ", fontsize=f(3.4), fontweight="bold", va="bottom")
    y -= 3
    kg.plot([x0, x0 + 305], [y, y], color=SIYAH, lw=0.3 * PT)
    y -= 4.5
    for s, x in (("KOD", 0), ("MEKÂN", 12), ("PROGRAM m²", 205), ("PLAN m²", 245), ("FARK", 285)):
        kg.text(x0 + x, y, s, fontsize=f(1.8), color=GRI, va="bottom", ha="left" if x < 200 else "right" if False else "left")
    y -= 2
    onceki = None
    toplam_p = toplam_t = 0
    for kod, pv, ad, p, t in satir:
        if pv != onceki:
            y -= 4.2
            kg.text(x0, y, pv.upper(), fontsize=f(2.3), fontweight="bold", va="bottom")
            onceki = pv
        y -= 3.9
        kg.text(x0, y, kod, fontsize=f(2.1), color=GRI, va="bottom")
        kg.text(x0 + 12, y, ad, fontsize=f(2.1), va="bottom")
        kg.text(x0 + 225, y, f"{p:.0f}", fontsize=f(2.1), va="bottom", ha="right")
        kg.text(x0 + 265, y, f"{t:.1f}", fontsize=f(2.1), va="bottom", ha="right", fontweight="bold")
        fark = t - p
        kg.text(x0 + 302, y, f"{fark:+.1f}", fontsize=f(2.0), va="bottom", ha="right",
                color="#000" if abs(fark) <= max(2.5, 0.1 * p) else "#b00")
        toplam_p += p
        toplam_t += t
    y -= 5
    ek_top = sum(e[4] for e in ek)
    kg.text(x0 + 12, y, "Hol, koridor, dolap (programda +%15 içinde)", fontsize=f(2.1), va="bottom", color="#333")
    kg.text(x0 + 265, y, f"{ek_top:.1f}", fontsize=f(2.1), va="bottom", ha="right")
    y -= 2
    kg.plot([x0, x0 + 305], [y, y], color=SIYAH, lw=0.25 * PT)
    y -= 5
    brut = U.area / 1e6
    kg.text(x0 + 12, y, "Toplam net", fontsize=f(2.4), va="bottom", fontweight="bold")
    kg.text(x0 + 225, y, f"{toplam_p:.0f}", fontsize=f(2.4), va="bottom", ha="right")
    kg.text(x0 + 265, y, f"{toplam_t + ek_top:.1f}", fontsize=f(2.4), va="bottom", ha="right", fontweight="bold")
    y -= 4.6
    kg.text(x0 + 12, y, "Brüt kapalı alan (dış duvar dahil)", fontsize=f(2.4), va="bottom", fontweight="bold")
    kg.text(x0 + 225, y, f"{round(toplam_p * PROG['brut_katsayi'])}", fontsize=f(2.4), va="bottom", ha="right")
    kg.text(x0 + 265, y, f"{brut:.1f}", fontsize=f(2.4), va="bottom", ha="right", fontweight="bold")
    y -= 4.6
    kg.text(x0 + 12, y, f"TAKS {brut / 1200:.2f} · avlu {Polygon(Y['acik']['avlu']).area / 1e6:.0f} m² · "
                        f"park {Polygon(Y['acik']['park']).area / 1e6:.0f} m² · geçit {Polygon(Y['acik']['gecit']).area / 1e6:.0f} m²",
            fontsize=f(2.1), va="bottom", color="#333")
    return y, top, brut


def anahtar_plan(kg, x, y, w=95):
    """1/1000 vaziyet: parsel, pavyonlar, girisler."""
    s = w / 60000.0
    c = (x + w / 2, y + w * 0.62)
    P = lambda a, b: (c[0] + a * s, c[1] + b * s)
    pen = box(-30000, -36000, 30000, 36000)
    yol = shape(ARAZI["yollar"]).intersection(pen)
    for b in ARAZI["binalar"]:
        g = Polygon(b["poly"]).intersection(pen)
        for p in getattr(g, "geoms", [g]):
            if p.geom_type == "Polygon" and not p.is_empty:
                kg.add_patch(MPoly([P(*q) for q in p.exterior.coords], closed=True, facecolor="#d6d6d6",
                                   edgecolor="none"))
    kg.add_patch(MPoly([P(*q) for q in AR["parsel"]], closed=True, facecolor="none", edgecolor=SIYAH,
                       lw=0.25 * PT, ls=(0, (4, 1.5))))
    for p in PAV:
        kg.add_patch(MPoly([P(*q) for q in p.exterior.coords], closed=True, facecolor=SIYAH, edgecolor="none"))
    for g in AR["girisler"]:
        q = P(g["x"] + g["yon"][0] * 3500, g["y"] + g["yon"][1] * 3500)
        kg.text(*q, g["ad"], fontsize=f(1.7), ha="center", va="center", fontweight="bold")
    kg.add_patch(Rectangle(P(-30000, -36000), 60000 * s, 72000 * s, fill=False, lw=0.18 * PT))
    kg.text(x, y + w * 0.62 + 36000 * s + 2, "ANAHTAR PLAN 1/1000", fontsize=f(2.2), fontweight="bold",
            va="bottom")


def lejant_notlar(kg, y):
    x0 = 512
    y -= 10
    kg.text(x0, y, "LEJANT", fontsize=f(3.0), fontweight="bold", va="bottom")
    kg.plot([x0, x0 + 190], [y - 2, y - 2], color=SIYAH, lw=0.25 * PT)
    items = [("duvar", "Kesilen duvar (dış 30 cm, pavyon derzi 24 cm)"), ("cam", "Cam bölme / cam cephe"),
             ("saçak", "Saçaklı galeri (üstte)"), ("tef", "Tefriş"), ("islak", "Islak hacim armatürü"),
             ("park", "Çocuk parkı (yumuşak zemin, çitli)"), ("parsel", "Parsel sınırı"), ("aks", "Sokak aksı")]
    for i, (t, s) in enumerate(items):
        xx = x0 + (i % 2) * 95
        yy = y - 8 - (i // 2) * 6
        if t == "duvar":
            kg.add_patch(Rectangle((xx, yy), 8, 2.4, facecolor=SIYAH))
        elif t == "cam":
            kg.plot([xx, xx + 8], [yy + 0.9, yy + 0.9], color=SIYAH, lw=0.13 * PT)
            kg.plot([xx, xx + 8], [yy + 1.5, yy + 1.5], color=SIYAH, lw=0.13 * PT)
        elif t == "saçak":
            kg.plot([xx, xx + 8], [yy + 1.2, yy + 1.2], color=SIYAH, lw=0.18 * PT, ls=(0, (4, 2)))
        elif t == "tef":
            kg.add_patch(Rectangle((xx, yy), 8, 2.4, facecolor="#ececec", edgecolor=TEF, lw=0.13 * PT))
        elif t == "islak":
            kg.add_patch(Rectangle((xx, yy), 8, 2.4, facecolor="white", edgecolor=TEF, lw=0.13 * PT))
        elif t == "park":
            kg.add_patch(Rectangle((xx, yy), 8, 2.4, facecolor="#f7f7f7", edgecolor=SIYAH, lw=0.2 * PT, hatch=".."))
        elif t == "parsel":
            kg.plot([xx, xx + 8], [yy + 1.2, yy + 1.2], color=SIYAH, lw=0.35 * PT, ls=(0, (6, 1.5, 1, 1.5, 1, 1.5)))
        else:
            kg.plot([xx, xx + 8], [yy + 1.2, yy + 1.2], color="#8a8a8a", lw=0.2 * PT, ls=(0, (8, 2, 1.5, 2)))
        kg.text(xx + 11, yy + 1.2, s, fontsize=f(2.0), va="center")
    y = y - 8 - 4 * 6 - 4
    kg.text(x0, y, "NOTLAR", fontsize=f(3.0), fontweight="bold", va="bottom")
    kg.plot([x0, x0 + 190], [y - 2, y - 2], color=SIYAH, lw=0.25 * PT)
    notlar = [
        "Girişler (saha bilgisi): G4 ana giriş → lobi; G3 kafe; G2 çocuk girişi (park); G1 konaklama.",
        "Her WC çekirdeğinin kirli yüzü (temizlik, çöp, şaft) dış duvara dayanır; personel sokaktan",
        "girer, kullanıcı birimin içinden temiz koridora girer (bkz. P-00b).",
        "Gürültülü birimler (kafe, çocuk, park) doğu ve güneyde; konaklama sessiz batı cephede.",
        "Avluya bakan cepheler kırık (≈155°) ve camlı; köşe cepheleri girişlere ≈135° ile döner.",
        "Ölçüler cm. ±0.00 = iç döşeme üstü; avlu −0.05, meydanlar −0.15 (eşiksiz rampa %5).",
        "Yetişkin atölyesi kuzeye bakan şed çatı ışığı alır (çatı planında).",
        "Kesit hatları etkileşimli plandan seçilecek (A-A, B-B).",
    ]
    for i, n in enumerate(notlar):
        kg.text(x0, y - 7 - i * 4.4, n, fontsize=f(2.0), va="bottom")
    return y - 7 - len(notlar) * 4.4


def dxf_yaz(yol):
    doc = ezdxf.new("R2010", setup=True)
    doc.units = ezdxf.units.MM
    msp = doc.modelspace()
    for ad, renk in (("DUVAR", 7), ("CAM", 4), ("KAPI", 3), ("PENCERE", 4), ("TEFRIS", 8), ("MEKAN", 2),
                     ("PARSEL", 1), ("CEVRE", 9), ("PEYZAJ", 3), ("GALERI", 6)):
        doc.layers.add(ad, color=renk)
    for g in getattr(W_kesik, "geoms", [W_kesik]):
        msp.add_lwpolyline(list(g.exterior.coords), close=True, dxfattribs={"layer": "DUVAR"})
        for h in g.interiors:
            msp.add_lwpolyline(list(h.coords), close=True, dxfattribs={"layer": "DUVAR"})
        hatch = msp.add_hatch(color=7, dxfattribs={"layer": "DUVAR"})
        hatch.paths.add_polyline_path(list(g.exterior.coords), is_closed=True)
        for h in g.interiors:
            hatch.paths.add_polyline_path(list(h.coords), is_closed=True)
    for l in cam_cizgi:
        msp.add_lwpolyline(list(l.coords), dxfattribs={"layer": "CAM"})
    for t in Y["tefris"]:
        if t["t"] == "dik":
            msp.add_lwpolyline(list(dondur_dik(t["c"], t["w"], t["h"], t.get("a", 0)).exterior.coords), close=True,
                               dxfattribs={"layer": "TEFRIS"})
        elif t["t"] in ("daire", "agac", "donme"):
            msp.add_circle(t["c"], t["r"], dxfattribs={"layer": "PEYZAJ" if t["t"] == "agac" else "TEFRIS"})
    for m in MEKAN:
        msp.add_text(f"{m['ad']} {m['alan']:.2f} m2", height=250 if not m["kucuk"] else 150,
                     dxfattribs={"layer": "MEKAN"}).set_placement(m["p"], align=ezdxf.enums.TextEntityAlignment.MIDDLE_CENTER)
    msp.add_lwpolyline(AR["parsel"], close=True, dxfattribs={"layer": "PARSEL"})
    for k, v in Y["acik"].items():
        if k == "galeri":
            for g in v:
                msp.add_lwpolyline(g, dxfattribs={"layer": "GALERI"})
        else:
            msp.add_lwpolyline(v, close=True, dxfattribs={"layer": "PEYZAJ"})
    for b in ARAZI["binalar"]:
        msp.add_lwpolyline(b["poly"], close=True, dxfattribs={"layer": "CEVRE"})
    for k in Y["kapilar"]:
        tx, ty, _ = yon(k["p"])
        x, y, w = k["p"][0], k["p"][1], k["w"]
        msp.add_line((x - tx * w / 2, y - ty * w / 2), (x + tx * w / 2, y + ty * w / 2), dxfattribs={"layer": "KAPI"})
    for p in Y["pencereler"]:
        tx, ty, _ = yon(p["p"])
        x, y, w = p["p"][0], p["p"][1], p["w"]
        msp.add_line((x - tx * w / 2, y - ty * w / 2), (x + tx * w / 2, y + ty * w / 2),
                     dxfattribs={"layer": "PENCERE"})
    doc.saveas(yol)


def main():
    fig, kg = pafta_kur()
    cevre(kg)
    akslar(kg)
    dis_mekan(kg)
    poly_ciz(kg, ZEMIN, facecolor="white", edgecolor="none", zorder=5)
    tefris_ciz(kg)
    for l in sanal_cizgi:
        cizgi_ciz(kg, l.intersection(ZEMIN.buffer(1)), color="#9a9a9a", lw=0.1 * PT, ls=(0, (1, 1.5)), zorder=10)
    for l in cam_cizgi:
        for d in (-30, 30):
            cizgi_ciz(kg, l.parallel_offset(d, "left").difference(ACIK), color=SIYAH, lw=0.13 * PT, zorder=11)
    poly_ciz(kg, W_kesik, facecolor=SIYAH, edgecolor=SIYAH, lw=0.1 * PT, zorder=11, ic_renk="white")
    pencereler_ciz(kg)
    kapilar_ciz(kg)
    mekan_etiket(kg)
    for k in Y["kotlar"]:
        kot(kg, k["p"], k["z"], k["tip"])
    olculer(kg)
    kg.text(52, 572, "ZEMİN KAT PLANI", fontsize=f(4.4), fontweight="bold", va="bottom")
    kg.text(52, 566, "1/100", fontsize=f(3.0), va="bottom")
    kuzey_oku(kg, 470, 548)
    olcek_cubugu(kg, 400, 18)
    y, top, brut = sag_panel(kg)
    yl = lejant_notlar(kg, y)
    anahtar_plan(kg, 722, 214 if yl > 160 else 120, 95)
    with PdfPages(os.path.join(CIKTI, "plan_1-100.pdf")) as pdf:
        pdf.savefig(fig)
    fig.savefig(os.path.join(CIKTI, "pafta_P-02_zemin_kat.png"), dpi=110)
    plt.close(fig)
    dxf_yaz(os.path.join(CIKTI, "plan_zemin_kat.dxf"))
    json.dump({"mekanlar": [{k: v for k, v in m.items() if k != "poly"} for m in MEKAN], "brut": brut},
              open(os.path.join(CIKTI, "mekan_listesi.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("brut", round(brut, 1), "TAKS", round(brut / 1200, 3))
    for k in sorted(top):
        print(k, round(top[k], 1), PROG_NET.get(k, ""))


if __name__ == "__main__":
    main()
