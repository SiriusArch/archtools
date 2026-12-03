"""konut-alani v2: zemin kat plani (1/100), A-A ve B-B kesitleri, iki gorunus (1/100).

Tek kaynak model.json -> ic_model.kur() (duvar, aciklik, kolon, merdiven, asansor, tefris, 3B prizmalar).
Kullanim: python3 uret_v2.py [surum]   (varsayilan v2)
Cikti: cikti/<surum>/ paftalar_1-100.pdf, pafta_*.png, *.dxf
"""
import math
import os
import random
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.backends.backend_pdf import PdfPages
from shapely import affinity
from shapely.geometry import LineString, MultiLineString, Point, Polygon, box
from shapely.ops import linemerge, unary_union

sys.argv = sys.argv[:2] if len(sys.argv) > 1 else sys.argv + ["v2"]
import ic_model as I
import uret as U
from uret import ACIK, GRI, KOYU, PT, SIYAH, Gorunum, kot_yazi

M, A = I.M, I.A
SURUM = sys.argv[1]
CIKTI = os.path.join(I.KOK, "cikti", SURUM)
os.makedirs(CIKTI, exist_ok=True)
R = I.kur()
OLCEK = 100
TARIH = "03.12.2026"
MOB_DOLGU, MOB_CIZGI = "#ededed", "#6e6e6e"
CAM_DOLGU = "#e4e8ea"
f = lambda mm: mm / 0.72 * PT  # kagit mm -> punto


# ================================================================ yardimcilar
def halkalar(g):
    for p in getattr(g, "geoms", [g]):
        if p.geom_type == "Polygon" and not p.is_empty:
            yield p


def poly_ciz(g, geo, lw=0.18, renk=SIYAH, dolgu=None, z=2, katman="CIZGI", ls="-", desen=None):
    for p in halkalar(geo):
        g.cizgi(list(p.exterior.coords)[:-1], lw=lw, renk=renk, kapali=True, dolgu=dolgu, z=z, katman=katman,
                ls=ls, desen=desen, delikler=[list(r.coords)[:-1] for r in p.interiors])


def hat_ciz(g, geo, lw=0.18, renk=SIYAH, z=3, katman="CIZGI", ls="-"):
    if geo.is_empty:
        return
    if geo.geom_type in ("Polygon", "MultiPolygon"):
        for p in halkalar(geo):
            hat_ciz(g, p.exterior, lw, renk, z, katman, ls)
            for r in p.interiors:
                hat_ciz(g, r, lw, renk, z, katman, ls)
        return
    if geo.geom_type in ("MultiLineString", "GeometryCollection"):
        for s in geo.geoms:
            hat_ciz(g, s, lw, renk, z, katman, ls)
        return
    if geo.geom_type in ("LineString", "LinearRing") and len(geo.coords) > 1:
        g.cizgi(list(geo.coords), lw=lw, renk=renk, z=z, katman=katman, ls=ls)


def ekle(p, e, s):
    return (p[0] + e[0] * s, p[1] + e[1] * s)


def pafta(gen, yuk, cizim_adi, olcek_yazi, no):
    """A1 (841x594) yatay pafta: ince cerceve, sag altta kunye."""
    fig = plt.figure(figsize=(gen / 25.4, yuk / 25.4))
    kg = fig.add_axes([0, 0, 1, 1])
    kg.set_xlim(0, gen)
    kg.set_ylim(0, yuk)
    kg.axis("off")
    kg.add_patch(plt.Rectangle((20, 10), gen - 30, yuk - 20, fill=False, lw=0.5 * PT))
    x0, y0, w, h = gen - 10 - 180, 10, 180, 52
    kg.add_patch(plt.Rectangle((x0, y0), w, h, fill=False, lw=0.35 * PT))
    for yy in (y0 + 12, y0 + 24, y0 + 38):
        kg.plot([x0, x0 + w], [yy, yy], color=SIYAH, lw=0.13 * PT)
    kg.plot([x0 + 90, x0 + 90], [y0, y0 + 24], color=SIYAH, lw=0.13 * PT)

    def satir(x, y, etiket, deger, h=3.0, kalin=False):
        kg.text(x + 3, y + 8.2, etiket, fontsize=f(2.0), color=GRI, va="bottom")
        kg.text(x + 3, y + 2.4, deger, fontsize=f(h), va="bottom", fontweight="bold" if kalin else "normal")

    kg.text(x0 + 3, y0 + 46.5, "PROJE", fontsize=f(2.0), color=GRI, va="bottom")
    kg.text(x0 + 3, y0 + 40.5, "KONUT ALANI · ATÖLYE YAPILARI", fontsize=f(4.0), va="bottom", fontweight="bold")
    satir(x0, y0 + 24, "ÇİZİM", cizim_adi, h=3.5, kalin=True)
    satir(x0, y0 + 12, "ÖLÇEK", olcek_yazi)
    satir(x0 + 90, y0 + 12, "TARİH", TARIH)
    satir(x0, y0, "PAFTA NO", no, kalin=True)
    satir(x0 + 90, y0, "SÜRÜM", SURUM)
    return fig, kg


def eksen(fig, gen, yuk, px, py, w, h, mx0, my0, olcek=OLCEK):
    ax = fig.add_axes([px / gen, py / yuk, w / gen, h / yuk])
    ax.set_xlim(mx0, mx0 + w * olcek)
    ax.set_ylim(my0, my0 + h * olcek)
    ax.set_aspect("equal")
    ax.axis("off")
    return ax


def baslik(kg, x, y, s, alt=None, olcek_yazi="1/100"):
    """ArchDaily tarzi baslik: numara dairesi, kalin ad, ince olcek."""
    t = kg.text(x, y, s, fontsize=f(5.0), fontweight="bold", va="bottom")
    fig = kg.figure
    bb = t.get_window_extent(renderer=fig.canvas.get_renderer())
    w = bb.width / fig.dpi * 25.4
    kg.text(x + w + 4, y + 0.3, olcek_yazi, fontsize=f(3.0), va="bottom", color=KOYU)
    kg.plot([x, x + w + 4 + len(olcek_yazi) * 2.0], [y - 2, y - 2], color=SIYAH, lw=0.35 * PT)
    if alt:
        kg.text(x, y - 7, alt, fontsize=f(2.5), va="bottom", color=GRI)


def olcek_cubugu(kg, x, y, olcek, adimlar, etiket=True):
    mm_m = 1000 / olcek
    onceki = 0
    for i, a in enumerate(adimlar[1:]):
        kg.add_patch(plt.Rectangle((x + onceki * mm_m, y), (a - onceki) * mm_m, 1.8,
                                   facecolor=SIYAH if i % 2 == 0 else "white", edgecolor=SIYAH, lw=0.13 * PT))
        onceki = a
    for a in adimlar:
        kg.text(x + a * mm_m, y + 3, f"{a:g}", fontsize=f(2.2), ha="center", va="bottom")
    kg.text(x + adimlar[-1] * mm_m + 3, y + 0.2, "m", fontsize=f(2.2), va="bottom")


def kuzey_oku(kg, x, y, r=9):
    kg.add_patch(plt.Circle((x, y), r, fill=False, lw=0.18 * PT))
    kg.add_patch(plt.Polygon([(x, y + r * 1.25), (x - r * 0.36, y - r * 0.55), (x, y - r * 0.25)], closed=True,
                             facecolor=SIYAH, edgecolor=SIYAH, lw=0.13 * PT))
    kg.add_patch(plt.Polygon([(x, y + r * 1.25), (x + r * 0.36, y - r * 0.55), (x, y - r * 0.25)], closed=True,
                             facecolor="white", edgecolor=SIYAH, lw=0.13 * PT))
    kg.text(x, y + r * 1.25 + 2, "K", fontsize=f(4.0), ha="center", va="bottom", fontweight="bold")


def hat_geo(h):
    p1, p2 = h["p1"], h["p2"]
    L = math.hypot(*h["yon"])
    n = (h["yon"][0] / L, h["yon"][1] / L)
    return p1, p2, n, (n[1], -n[0])


# ================================================================ PLAN 1/100
def plan_ciz():
    g = Gorunum(OLCEK)
    s = OLCEK
    gorus = box(-21000, -23500, 19500, 23500)
    # --- cevre: yollar ve komsu yapilar (cok acik)
    # tasarim binalarinin ust kat izdusumu (kesikli): zemin izinden tasan kisim yok; ust kat sinirlari
    # --- tefris
    for mb in R["mobilyalar"]:
        tefris_plan(g, mb)
    # --- merdiven ve asansor
    for m in R["merdivenler"]:
        merdiven_plan(g, m)
    for a_ in R["asansorler"]:
        ic = a_["ic"]
        c = list(ic.exterior.coords)
        hat_ciz(g, LineString([c[0], c[2]]), lw=0.13, renk=KOYU, katman="ASANSOR")
        hat_ciz(g, LineString([c[1], c[3]]), lw=0.13, renk=KOYU, katman="ASANSOR")
        hat_ciz(g, ic.buffer(-80, join_style=2), lw=0.13, renk=KOYU, katman="ASANSOR")
    # --- acikliklar
    for o in R["aciklar"]:
        if o["tur"] == "pencere":
            pencere_plan(g, o)
        else:
            kapi_plan(g, o)
    for a_ in R["asansorler"]:  # asansor kapisi: iki ince cizgi
        k = a_["kapi"].buffer(-150, join_style=2)
        hat_ciz(g, k, lw=0.13, katman="KAPI")
    # --- kesilen duvarlar ve kolonlar: siyah poche
    duvar = unary_union([R["plan_duvar"]] + [k["poly"] for k in R["kolonlar"]])
    poly_ciz(g, duvar, lw=0.35, dolgu=SIYAH, z=8, katman="DUVAR_KESIT")
    # --- akslar, olculer
    akslar_ve_olculer(g)
    # --- mekan adlari ve alanlar
    for mk in R["mekanlar"]:
        x, y = mk["p"]
        h1 = 3.5 if mk["alan"] > 10 else 2.0
        h2 = 2.5 if mk["alan"] > 10 else 1.8
        g.yazi(x, y + (1.6 if h1 > 3 else 1.1) * s, mk["ad"], h=h1, kalin=True, z=30, katman="MEKAN")
        g.yazi(x, y - (2.4 if h1 > 3 else 1.5) * s, f"{mk['alan']:.2f} m²", h=h2, z=30, katman="MEKAN", renk=KOYU)
    # kotlar: ic ±0.00, dis -0.15
    for kod, (cf, p) in {"B1": ("F1n", (1500, 3600)), "B2": ("F2", (4300, 6600)), "B3": ("F3", (1600, 1500)),
                         "B1s": ("F1s", (3500, 2200))}.items():
        x, y = I.CF[cf].w(p)
        U.plan_kotu(g, x, y, 0, h=2.5)
    for cf, p in (("F2", (-1900, 6200)), ("F3", (-1900, 3500)), ("F1s", (10400, 5100)), ("F1n", (4400, -2600))):
        x, y = I.CF[cf].w(p)
        U.plan_kotu(g, x, y, -150, h=2.5)
    # --- kesit ve gorunus hatlari
    for h in M["hatlar"]:
        hat_isareti(g, h)
    return g


def tefris_plan(g, mb):
    t, c, e, w, d = mb["tip"], mb["c"], mb["e"], mb["w"], mb["d"]
    n = (-e[1], e[0])
    P = mb["poly"]
    kw = dict(lw=0.13, renk=MOB_CIZGI, z=4, katman="TEFRIS")
    if t == "tabure":
        poly_ciz(g, P, dolgu="white", **kw)
        return
    if t == "masa":
        poly_ciz(g, P, dolgu=MOB_DOLGU, **kw)
        return
    if t in ("klozet",):
        # e: genislik yonu, n: derinlik. Rezervuar arka tarafta (-n)
        tank = I.dikdortgen(ekle(c, n, -d / 2 + 90), e, w, 180)
        kase = Point(ekle(c, n, 70)).buffer(1, 24)
        kase = affinity.scale(kase, w * 0.42, (d - 180) * 0.48, origin=kase.centroid)
        ang = math.degrees(math.atan2(e[1], e[0]))
        kase = affinity.rotate(kase, ang, origin=kase.centroid)
        poly_ciz(g, tank, dolgu="white", **kw)
        poly_ciz(g, kase, dolgu="white", **kw)
        return
    if t in ("lavabo", "pisuar"):
        poly_ciz(g, P, dolgu="white", **kw)
        hav = Point(ekle(c, n, 30)).buffer(1, 24)
        hav = affinity.scale(hav, w * 0.33, d * 0.30, origin=hav.centroid)
        hav = affinity.rotate(hav, math.degrees(math.atan2(e[1], e[0])), origin=hav.centroid)
        poly_ciz(g, hav, dolgu="white", **kw)
        return
    if t == "mutfak":
        poly_ciz(g, P, dolgu=MOB_DOLGU, **kw)
        ev = I.dikdortgen(ekle(c, e, -w * 0.22), e, 500, 380)
        poly_ciz(g, ev, dolgu="white", **kw)
        for sx in (0.18, 0.36):
            for sy in (-0.18, 0.18):
                q = ekle(ekle(c, e, w * sx), n, d * sy)
                poly_ciz(g, Point(q).buffer(75, 16), dolgu="white", **kw)
        return
    if t == "raf":
        poly_ciz(g, P, dolgu="white", **kw)
        cc = list(P.exterior.coords)
        hat_ciz(g, LineString([cc[0], cc[2]]), **kw)
        return
    if t == "buzdolabi":
        poly_ciz(g, P, dolgu="white", **kw)
        hat_ciz(g, P.buffer(-60, join_style=2), **kw)
        return
    if t == "makine":
        poly_ciz(g, P, dolgu=MOB_DOLGU, **kw)
        hat_ciz(g, P.buffer(-150, join_style=2), **kw)
        poly_ciz(g, Point(c).buffer(min(w, d) * 0.18, 20), dolgu="white", **kw)
        return
    if t == "podyum":
        poly_ciz(g, P, dolgu="white", **kw)
        hat_ciz(g, P.buffer(-100, join_style=2), lw=0.09, renk=MOB_CIZGI, z=4, katman="TEFRIS", ls=(0, (3, 2)))
        return
    if t == "tezgah":
        poly_ciz(g, P, dolgu=MOB_DOLGU, **kw)
        hat_ciz(g, LineString([ekle(ekle(c, e, -w / 2), n, d / 2 - 60), ekle(ekle(c, e, w / 2), n, d / 2 - 60)]), **kw)
        return
    poly_ciz(g, P, dolgu=MOB_DOLGU, **kw)


def merdiven_plan(g, m):
    kk = m["katlar"][0]
    cf = I.CF[m["cf"]]
    kw = dict(lw=0.13, renk=SIYAH, z=5, katman="MERDIVEN")
    bas = [b for b in kk["basamak"] if b[2] == 1]
    ikinci = [b for b in kk["basamak"] if b[2] == 2]
    kir = max(3, int(len(bas) * 0.55))  # +1.20'de kirilma
    for rect, zt, kol, k in bas:
        if k <= kir:
            hat_ciz(g, rect, **kw)
    for rect, zt, kol, k in bas:
        if k > kir:
            hat_ciz(g, rect, lw=0.09, renk=GRI, z=5, katman="MERDIVEN", ls=(0, (3, 2)))
    for rect, zt, kol, k in ikinci:
        hat_ciz(g, rect, lw=0.09, renk=GRI, z=5, katman="MERDIVEN", ls=(0, (3, 2)))
    hat_ciz(g, kk["sahanlik"], lw=0.09, renk=GRI, z=5, katman="MERDIVEN", ls=(0, (3, 2)))
    # merdiven boslugu ortasi (korkuluk)
    o, en = m["o"], m["en"]
    kol = (en - 100) / 2
    for du in (kol, kol + 100):
        hat_ciz(g, LineString([cf.w((o[0] + du, kk["s1"])), cf.w((o[0] + du, m["vL"]))]), **kw)
    # kirilma cizgisi (zikzak)
    u1 = m["u1"]
    vk = kk["s1"] + kir * 280 + 60
    zz = [(u1[0] - 80, vk - 250), (u1[0] + (u1[1] - u1[0]) * 0.45, vk - 250), (u1[0] + (u1[1] - u1[0]) * 0.52, vk - 50),
          (u1[0] + (u1[1] - u1[0]) * 0.58, vk - 450), (u1[0] + (u1[1] - u1[0]) * 0.65, vk - 250), (u1[1] + 80, vk - 250)]
    hat_ciz(g, LineString([cf.w(p) for p in zz]), lw=0.18, renk=SIYAH, z=6, katman="MERDIVEN")
    # cikis oku
    um = (u1[0] + u1[1]) / 2
    a0, a1 = cf.w((um, kk["s1"] + 140)), cf.w((um, vk - 450))
    g.cizgi([a0, a1], lw=0.13, z=6, katman="MERDIVEN")
    g.cizgi([a0], lw=0, z=6)
    poly_ciz(g, Point(a0).buffer(70, 12), lw=0.13, dolgu=SIYAH, z=6, katman="MERDIVEN")
    e = cf.v
    q = ekle(a1, e, 0)
    ok = Polygon([ekle(q, e, 0), ekle(ekle(q, e, -260), cf.u, 90), ekle(ekle(q, e, -260), cf.u, -90)])
    poly_ciz(g, ok, lw=0.13, dolgu=SIYAH, z=6, katman="MERDIVEN")
    sx, sy = cf.w((um, kk["s1"] - 380))
    g.yazi(sx, sy, f"{len(bas) + len(ikinci) + 2}×{kk['r'] / 10:.1f}/28", h=1.8, z=7, katman="MERDIVEN",
           aci=math.degrees(cf.a))


def pencere_plan(g, o):
    c, e, t, w = o["c"], o["e"], o["t"], o["w"]
    n = (-e[1], e[0])
    kw = dict(lw=0.18, z=6, katman="PENCERE")
    for sy in (-t / 2, t / 2):
        g.cizgi([ekle(ekle(c, e, -w / 2), n, sy), ekle(ekle(c, e, w / 2), n, sy)], **kw)
    for sy in (-25, 25):
        g.cizgi([ekle(ekle(c, e, -w / 2), n, sy), ekle(ekle(c, e, w / 2), n, sy)], lw=0.13, z=6, katman="PENCERE")
    # kasalar
    for sx in (-w / 2, w / 2):
        g.cizgi([ekle(ekle(c, e, sx), n, -60), ekle(ekle(c, e, sx), n, 60)], lw=0.13, z=6, katman="PENCERE")
    if w >= 2000:  # orta kayit
        g.cizgi([ekle(c, n, -45), ekle(c, n, 45)], lw=0.13, z=6, katman="PENCERE")


def kapi_plan(g, o):
    c, e, n, t, w = o["c"], o["e"], o["n"], o["t"], o["w"]
    kw = dict(lw=0.25, z=6, katman="KAPI")
    yuz = ekle(c, n, t / 2)
    if o["cift"]:
        kanatlar = [(ekle(yuz, e, -w / 2), e, w / 2), (ekle(yuz, e, w / 2), (-e[0], -e[1]), w / 2)]
    else:
        mv = (e[0] * o["mente"], e[1] * o["mente"])
        kanatlar = [(ekle(yuz, mv, w / 2), (-mv[0], -mv[1]), w)]
    for H, ic, L in kanatlar:
        uc = ekle(H, n, L)
        g.cizgi([H, uc], **kw)
        # kanat kalinligi
        poly_ciz(g, Polygon([H, uc, ekle(uc, ic, 40), ekle(H, ic, 40)]), lw=0.18, dolgu="white", z=6, katman="KAPI")
        a0 = math.atan2(n[1], n[0])
        a1 = math.atan2(ic[1], ic[0])
        da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        yay = [ekle(H, (math.cos(a0 + da * i / 24), math.sin(a0 + da * i / 24)), L) for i in range(25)]
        g.cizgi(yay, lw=0.09, renk=KOYU, z=6, katman="KAPI")
    # esik cizgileri
    for sy in (-t / 2, t / 2):
        g.cizgi([ekle(ekle(c, e, -w / 2), n, sy), ekle(ekle(c, e, w / 2), n, sy)], lw=0.09, renk=GRI, z=5,
                katman="KAPI")


def kumele(degerler, tol=700):
    degerler = sorted(degerler)
    gruplar = []
    for v in degerler:
        if gruplar and v - gruplar[-1][-1] < tol:
            gruplar[-1].append(v)
        else:
            gruplar.append([v])
    return [sum(gr) / len(gr) for gr in gruplar]


AKS_AYAR = {  # bina: (cerceve, parca kutusu, olcu yuzleri [(eksen, taraf)], sayi balon tarafi, harf balon tarafi)
    "B1": [("F1s", (-5000, -1000, 12000, 10500), [("v", -1), ("u", -1)], -1, -1),
           ("F1n", (-5000, -9600, 4000, 9000), [("u", -1)], +1, -1)],
    "B2": [("F2", None, [("u", +1), ("v", +1)], -1, -1)],
    "B3": [("F3", None, [("u", +1), ("v", +1)], +1, -1)],
}


def akslar_ve_olculer(g):
    s = OLCEK
    harf, sayi = iter("ABCDEFGHIJKLMNOPRSTUVYZ"), iter(range(1, 40))
    for b in R["binalar"]:
        for cfk, kutu_, yuzler, sbal, hbal in AKS_AYAR[b["kod"]]:
            cf = I.CF[cfk]
            yerel = affinity.affine_transform(b["iz"], [cf.u[0], cf.u[1], cf.v[0], cf.v[1],
                                                        -(cf.o[0] * cf.u[0] + cf.o[1] * cf.u[1]),
                                                        -(cf.o[0] * cf.v[0] + cf.o[1] * cf.v[1])])
            # bu cercevenin kapsadigi parca: B1'de F1s guney blok (v<10800), F1n kuzey
            parca = yerel.intersection(box(*kutu_)) if kutu_ else yerel
            u0, v0, u1, v1 = parca.bounds
            kol = []
            for k in R["kolonlar"]:
                if k["bina"] != b["kod"]:
                    continue
                x, y = k["poly"].centroid.coords[0]
                dx, dy = x - cf.o[0], y - cf.o[1]
                ku, kv = dx * cf.u[0] + dy * cf.u[1], dx * cf.v[0] + dy * cf.v[1]
                if parca.buffer(200).contains(Point(ku, kv)):
                    kol.append((ku, kv))
            if not kol:
                continue
            us = kumele([p[0] for p in kol] + [u0 + 125, u1 - 125])
            vs = kumele([p[1] for p in kol] + [v0 + 125, v1 - 125])
            if cfk == "F1n":
                us = kumele([u0 + 125, 1790, u1 - 125 if u1 < 3700 else 3365])
            vs = kumele(vs, 1500)
            yuz_eks = {(e_, t_) for e_, t_ in yuzler}
            def uzun(eks, taraf):
                return 4200 if (eks, taraf) in yuz_eks else 1500
            # dusey akslar (sabit u): sayi; yatay akslar (sabit v): harf
            for uu in us:
                ua = v0 - uzun("v", -1) if sbal < 0 else v1 + uzun("v", 1)
                ub = v1 + 600 if sbal < 0 else v0 - 600
                a, bb = cf.w((uu, ua)), cf.w((uu, ub))
                g.cizgi([a, bb], lw=0.13, renk=GRI, ls=(0, (12, 3, 2, 3)), z=1, katman="AKS")
                aks_balonu(g, ekle(a, cf.v, 400 * sbal), str(next(sayi)))
            for vv in vs:
                ua = u0 - uzun("u", -1) if hbal < 0 else u1 + uzun("u", 1)
                ub = u1 + 600 if hbal < 0 else u0 - 600
                a, bb = cf.w((ua, vv)), cf.w((ub, vv))
                g.cizgi([a, bb], lw=0.13, renk=GRI, ls=(0, (12, 3, 2, 3)), z=1, katman="AKS")
                aks_balonu(g, ekle(a, cf.u, 400 * hbal), next(harf))
            # olcu zincirleri
            for yon, taraf in yuzler:
                zincirler(g, b, cf, parca, yon, taraf, us if yon == "v" else vs)


def aks_balonu(g, c, s_):
    r = 4 * OLCEK
    poly_ciz(g, Point(c).buffer(r, 32), lw=0.18, dolgu="white", z=20, katman="AKS")
    g.yazi(c[0], c[1], s_, h=3.0, z=21, katman="AKS")


def zincirler(g, b, cf, parca, yon, taraf, akslar):
    """yon='v': yuz sabit v (u boyunca olcu); yon='u': yuz sabit u (v boyunca olcu)."""
    u0, v0, u1, v1 = parca.bounds
    if yon == "v":
        sabit = v0 if taraf < 0 else v1
        lo, hi = u0, u1
    else:
        sabit = u0 if taraf < 0 else u1
        lo, hi = v0, v1
    # yuzdeki aciklik uclari
    uclar = []
    for o in R["aciklar"]:
        if o["duvar"] != "dis" or o["bina"] != b["kod"]:
            continue
        dx, dy = o["c"][0] - cf.o[0], o["c"][1] - cf.o[1]
        ou, ov = dx * cf.u[0] + dy * cf.u[1], dx * cf.v[0] + dy * cf.v[1]
        ed = abs(o["e"][0] * (cf.u if yon == "v" else cf.v)[0] + o["e"][1] * (cf.u if yon == "v" else cf.v)[1])
        yakin = abs((ov if yon == "v" else ou) - sabit) < 1200
        if ed > 0.97 and yakin:
            m = ou if yon == "v" else ov
            if lo < m < hi:
                uclar += [m - o["w"] / 2, m + o["w"] / 2]
    def nokta(t, ofs):
        return cf.w((t, sabit + taraf * ofs)) if yon == "v" else cf.w((sabit + taraf * ofs, t))
    sira = [(sorted(set([lo] + uclar + [hi])), 1100), (sorted(set([lo] + list(akslar) + [hi])), 1900),
            ([lo, hi], 2700)]
    for noktalar, ofs in sira:
        noktalar = [p for p in noktalar if lo - 1 <= p <= hi + 1]
        for a, bb in zip(noktalar, noktalar[1:]):
            if bb - a < 80:
                continue
            p1, p2 = nokta(a, ofs), nokta(bb, ofs)
            if (yon == "v") == (taraf < 0):
                p1, p2 = p2, p1
            # olcu cizgisi, p1->p2 sol tarafa yazi; ofset 0 (nokta zaten disarida)
            olcu_cizgi(g, p1, p2, kisa=bb - a < 600)


def olcu_cizgi(g, p1, p2, kisa=False):
    s = OLCEK
    dx, dy = p2[0] - p1[0], p2[1] - p1[1]
    L = math.hypot(dx, dy)
    ux, uy = dx / L, dy / L
    nx, ny = -uy, ux
    g.cizgi([ekle(p1, (ux, uy), -1.2 * s), ekle(p2, (ux, uy), 1.2 * s)], lw=0.13, katman="OLCU")
    t = 0.9 * s
    for q in (p1, p2):
        g.cizgi([(q[0] - (ux + nx) * t, q[1] - (uy + ny) * t), (q[0] + (ux + nx) * t, q[1] + (uy + ny) * t)],
                lw=0.30, katman="OLCU")
        g.cizgi([ekle(q, (nx, ny), -1.2 * s), ekle(q, (nx, ny), 1.2 * s)], lw=0.09, katman="OLCU")
    aci = math.degrees(math.atan2(uy, ux))
    ters = aci > 90 or aci <= -90
    if ters:
        aci -= 180 * (1 if aci > 0 else -1)
    nyaz = (-math.sin(math.radians(aci)), math.cos(math.radians(aci)))
    m = ((p1[0] + p2[0]) / 2 + nyaz[0] * 1.5 * s, (p1[1] + p2[1]) / 2 + nyaz[1] * 1.5 * s)
    if kisa:
        m = (m[0] + nyaz[0] * 1.6 * s, m[1] + nyaz[1] * 1.6 * s)
    g.yazi(m[0], m[1], f"{L / 10:.0f}", h=2.0, aci=aci, katman="OLCU", z=22)


def hat_isareti(g, h):
    s = OLCEK
    p1, p2, n, r = hat_geo(h)
    if h["tur"] == "kesit":
        g.cizgi([p1, p2], lw=0.13, renk=KOYU, ls=(0, (14, 3, 2, 3)), z=24, katman="KESIT_HATTI")
        for p, dis in ((p1, -1), (p2, 1)):
            q = ekle(p, r, -dis * 9 * s)
            g.cizgi([p, q], lw=0.6, z=25, katman="KESIT_HATTI")
            c = ekle(ekle(p, r, dis * 5 * s), (0, 0), 0)
            poly_ciz(g, Point(c).buffer(4.5 * s, 32), lw=0.25, dolgu="white", z=25, katman="KESIT_HATTI")
            g.yazi(c[0], c[1], h["ad"], h=3.5, kalin=True, z=26, katman="KESIT_HATTI")
            uc = ekle(p, n, 7 * s)
            ok = Polygon([uc, ekle(ekle(p, n, 3 * s), r, 1.8 * s), ekle(ekle(p, n, 3 * s), r, -1.8 * s)])
            g.cizgi([p, ekle(p, n, 3 * s)], lw=0.35, z=25, katman="KESIT_HATTI")
            poly_ciz(g, ok, lw=0.13, dolgu=SIYAH, z=25, katman="KESIT_HATTI")
    else:
        mid = ((p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2)
        c = mid
        poly_ciz(g, Point(c).buffer(5 * s, 32), lw=0.25, dolgu="white", z=25, katman="GORUNUS_HATTI")
        uc = ekle(c, n, 9 * s)
        ok = Polygon([uc, ekle(ekle(c, n, 3.5 * s), r, 4.2 * s), ekle(ekle(c, n, 3.5 * s), r, -4.2 * s)])
        poly_ciz(g, ok.difference(Point(c).buffer(5 * s, 32)), lw=0.13, dolgu=SIYAH, z=25, katman="GORUNUS_HATTI")
        g.yazi(c[0], c[1], h["ad"], h=3.0, kalin=True, z=26, katman="GORUNUS_HATTI")


def mekan_tablosu(kg, x, y):
    kg.text(x, y, "MEKAN LİSTESİ", fontsize=f(3.5), fontweight="bold", va="bottom")
    kg.plot([x, x + 150], [y - 2, y - 2], color=SIYAH, lw=0.35 * PT)
    yy = y - 8
    no = 1
    toplam = 0
    for b in R["binalar"]:
        kg.text(x, yy, b["ad"], fontsize=f(2.5), fontweight="bold", va="bottom", color=KOYU)
        yy -= 5.5
        alt = 0
        for mk in R["mekanlar"]:
            if mk["bina"] != b["kod"]:
                continue
            kg.text(x + 2, yy, f"{no:02d}", fontsize=f(2.5), va="bottom", color=GRI)
            kg.text(x + 14, yy, mk["ad"], fontsize=f(2.5), va="bottom")
            kg.text(x + 150, yy, f"{mk['alan']:.2f} m²", fontsize=f(2.5), va="bottom", ha="right")
            alt += mk["alan"]
            yy -= 5
            no += 1
        kg.plot([x + 90, x + 150], [yy + 3.8, yy + 3.8], color=GRI, lw=0.13 * PT)
        kg.text(x + 90, yy - 0.5, "net", fontsize=f(2.2), va="bottom", color=GRI)
        kg.text(x + 150, yy - 0.5, f"{alt:.2f} m²", fontsize=f(2.5), va="bottom", ha="right", fontweight="bold")
        kg.text(x + 14, yy - 0.5, f"brüt taban {b['iz'].area / 1e6:.2f} m²", fontsize=f(2.2), va="bottom",
                color=GRI)
        toplam += alt
        yy -= 9
    kg.plot([x, x + 150], [yy + 4.5, yy + 4.5], color=SIYAH, lw=0.25 * PT)
    kg.text(x, yy - 1, "ZEMİN KAT TOPLAM NET", fontsize=f(2.5), fontweight="bold", va="bottom")
    kg.text(x + 150, yy - 1, f"{toplam:.2f} m²", fontsize=f(2.5), va="bottom", ha="right", fontweight="bold")
    return yy - 10


NOTLAR = [
    "Ölçüler cm, kotlar m'dir. ±0.00 = zemin kat döşeme üstü.",
    "Dış duvar 25 cm, iç bölme 10–15 cm, WC kabinleri 5 cm.",
    "Kolon 30×30 cm betonarme (varsayım), aks aralığı ≤ 5.50 m.",
    "Kat yükseklikleri: zemin 4.50 m, normal kat 3.10 m.",
    "Pencere denizlikleri +0.90 (WC'lerde +1.80), lento +3.60.",
    "Kütle ve yükseklikler SketchUp modelinden alınmıştır.",
    "Tefriş yalnızca zemin kat için gösterilmiştir.",
]


def notlar(kg, x, y, w=150):
    kg.text(x, y, "GENEL NOTLAR", fontsize=f(3.5), fontweight="bold", va="bottom")
    kg.plot([x, x + w], [y - 2, y - 2], color=SIYAH, lw=0.35 * PT)
    yy = y - 8
    for i, s_ in enumerate(NOTLAR, 1):
        kg.text(x, yy, f"{i}.", fontsize=f(2.3), va="bottom", color=GRI)
        kg.text(x + 6, yy, s_, fontsize=f(2.3), va="bottom")
        yy -= 4.8
    return yy


def lejant(kg, x, y):
    kg.text(x, y, "LEJANT", fontsize=f(3.5), fontweight="bold", va="bottom")
    kg.plot([x, x + 150], [y - 2, y - 2], color=SIYAH, lw=0.35 * PT)
    ogeler = [("poche", "Kesilen duvar / kolon"), ("tefris", "Tefriş"), ("kesik", "Üst kat / kesim üstü"),
              ("aks", "Aks"), ("kesit", "Kesit hattı")]
    yy = y - 9
    for tip, ad in ogeler:
        if tip == "poche":
            kg.add_patch(plt.Rectangle((x, yy), 10, 3.5, facecolor=SIYAH, edgecolor=SIYAH, lw=0.2 * PT))
        elif tip == "tefris":
            kg.add_patch(plt.Rectangle((x, yy), 10, 3.5, facecolor=MOB_DOLGU, edgecolor=MOB_CIZGI, lw=0.13 * PT))
        elif tip == "kesik":
            kg.plot([x, x + 10], [yy + 1.75, yy + 1.75], color=GRI, lw=0.13 * PT, ls=(0, (3, 2)))
        elif tip == "aks":
            kg.plot([x, x + 10], [yy + 1.75, yy + 1.75], color=GRI, lw=0.13 * PT, ls=(0, (12, 3, 2, 3)))
        else:
            kg.plot([x, x + 10], [yy + 1.75, yy + 1.75], color=SIYAH, lw=0.6 * PT)
        kg.text(x + 14, yy + 0.3, ad, fontsize=f(2.5), va="bottom")
        yy -= 6
    return yy


def plan_paftasi():
    gen, yuk = 841, 594
    fig, kg = pafta(gen, yuk, "ZEMİN KAT PLANI", "1/100", "P-01")
    g = plan_ciz()
    # plan alani: x 25..455 kagit, y 30..580
    mx0, my0 = -21500, -24500
    ax = eksen(fig, gen, yuk, 22, 40, 430, 510, mx0, my0)
    g.mpl(ax)
    baslik(kg, 32, 40, "ZEMİN KAT PLANI", "Atölye yapıları · kot ±0.00")
    sag = 470
    kuzey_oku(kg, 800, 545, r=10)
    olcek_cubugu(kg, sag, 556, OLCEK, [0, 1, 2, 5, 10])
    yy = mekan_tablosu(kg, sag, 530)
    yy = lejant(kg, sag, yy - 4)
    notlar(kg, sag, yy - 6)
    anahtar(kg, 680, 120, 140, M["hatlar"])
    g.dxf(os.path.join(CIKTI, "plan_zemin_1-100.dxf"))
    return fig


def anahtar(kg, x, y, w, hatlar, baslik_=True):
    fig = kg.figure
    gen, yuk = fig.get_size_inches() * 25.4
    ax = fig.add_axes([x / gen, y / yuk, w / gen, w / yuk])
    ax.set_aspect("equal")
    ax.axis("off")
    for pg in U.YOLLAR["poligonlar"]:
        ax.add_patch(plt.Polygon(pg["o"], closed=True, facecolor="#f0f0f0", edgecolor="none"))
    for fz in U.VERI["yuzler"]:
        if fz["m"] in U.CEVRE and U.yatay_mi(fz) and fz["o"][0][2] > 100:
            ax.add_patch(plt.Polygon([p[:2] for p in fz["o"]], closed=True, facecolor="#dedede",
                                     edgecolor="#b0b0b0", lw=0.09 * PT))
    for b in R["binalar"]:
        ax.add_patch(plt.Polygon(list(b["iz"].exterior.coords), closed=True, facecolor=SIYAH, edgecolor=SIYAH,
                                 lw=0.13 * PT))
    for h in hatlar:
        p1, p2, n, r = hat_geo(h)
        renk = "#c0392b" if h["tur"] == "kesit" else "#1f5fa8"
        if h["tur"] == "kesit":
            ax.plot([p1[0], p2[0]], [p1[1], p2[1]], color=renk, lw=0.5 * PT, ls=(0, (6, 2, 1, 2)))
        m = ((p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2)
        ax.annotate("", xy=(m[0] + n[0] * 5000, m[1] + n[1] * 5000), xytext=m,
                    arrowprops=dict(arrowstyle="-|>", lw=0.5, color=renk))
        ax.text(p2[0] if h["tur"] == "kesit" else m[0] - n[0] * 2500, p2[1] if h["tur"] == "kesit" else m[1] - n[1] * 2500,
                h["ad"], fontsize=f(2.5), color=renk, fontweight="bold", ha="center", va="center")
    ax.set_xlim(-30000, 30000)
    ax.set_ylim(-30000, 30000)
    if baslik_:
        kg.text(x + w / 2, y - 4, "ANAHTAR PLAN", fontsize=f(2.3), ha="center", color=GRI)


# ================================================================ KESIT / GORUNUS 1/100
ACIK_GRI = "#d6d6d6"


def kesit_cizimi(h):
    """Prizma modelinden gizli cizgi temizlenmis kesit/gorunus. Dondurur: (Gorunum, L, zmax)."""
    g = Gorunum(OLCEK)
    p1, p2, n, r = hat_geo(h)
    L = math.hypot(p2[0] - p1[0], p2[1] - p1[1])
    kesit = h["tur"] == "kesit"
    DMAX = 32000 if kesit else 70000
    # dunya -> (yatay h, derinlik d)
    mat = [r[0], r[1], n[0], n[1], -(p1[0] * r[0] + p1[1] * r[1]), -(p1[0] * n[0] + p1[1] * n[1])]
    kutu = box(-200, 0, L + 200, DMAX)
    cizgi0 = LineString([(-1e6, 0), (1e6, 0)])
    kesik = {"duvar": [], "doseme": [], "kolon": [], "merdiven": [], "mobilya": [], "cam": [], "kapi": []}
    yuzler = []  # (derinlik, poligon(h,z), kategori, kenarlar)
    for pr in R["prizmalar"]:
        P = affinity.affine_transform(pr["poly"], mat)
        if not P.intersects(kutu):
            continue
        z0, z1 = pr["z0"], pr["z1"]
        if kesit:
            kes = P.intersection(cizgi0)
            for sg in getattr(kes, "geoms", [kes]):
                if sg.geom_type == "LineString" and sg.length > 1:
                    xs = [c[0] for c in sg.coords]
                    kesik[pr["k"]].append(box(min(xs), z0, max(xs), z1))
            P = P.intersection(kutu)
        if P.is_empty:
            continue
        for Q in halkalar(P):
            Q = Q.buffer(0)
            for Qq in halkalar(Q):
                cs = list(Qq.exterior.coords)
                ccw = Qq.exterior.is_ccw
                for a, b_ in zip(cs, cs[1:]):
                    if abs(a[1]) < 2 and abs(b_[1]) < 2 and kesit:
                        continue  # kesim yuzu
                    ex, ey = b_[0] - a[0], b_[1] - a[1]
                    # dis normal: ccw icin (ey,-ex)
                    nx_, ny_ = (ey, -ex) if ccw else (-ey, ex)
                    if ny_ >= 0:  # bakana donuk degil (d+ yonune bakiyor)
                        continue
                    if abs(ex) < 1:
                        continue
                    hlo, hhi = min(a[0], b_[0]), max(a[0], b_[0])
                    yuzler.append((min(a[1], b_[1]), box(hlo, z0, hhi, z1), pr["k"], (a[1] + b_[1]) / 2))
    # ayni duzlemdeki (ayni derinlik) yuzleri birlestir: duvar bantlari tek yuz olur
    gruplar = {}
    for d, F, k, dm in yuzler:
        sinif = "yapi" if k in ("duvar", "doseme", "kolon", "merdiven") else k
        anahtar = (round(dm / 30), round(d / 30), sinif)
        gruplar.setdefault(anahtar, [d, [], k])
        gruplar[anahtar][1].append(F)
    yuzler = [(v[0], unary_union(v[1]), v[2], 0) for v in gruplar.values()]
    yuzler.sort(key=lambda t: t[0])
    # kesilen poche
    poche = unary_union(kesik["duvar"] + kesik["doseme"] + kesik["kolon"] + kesik["merdiven"])
    mob_kes = unary_union(kesik["mobilya"]) if kesik["mobilya"] else Polygon()
    cam_kes = unary_union(kesik["cam"] + kesik["kapi"]) if (kesik["cam"] or kesik["kapi"]) else Polygon()
    ortu = unary_union([poche, mob_kes, cam_kes])
    ilgili = set()
    for b in R["binalar"]:
        for parca, H in b["parcalar"]:
            Pp = affinity.affine_transform(parca, mat)
            if Pp.intersects(kutu if not kesit else box(-200, 0, L + 200, 12000)):
                ilgili.add(H)
    zmax = max(ilgili) if ilgili else 0
    kotlar = {-150, 0} | {H for H in ilgili}
    kotlar |= {z for z in I.seviyeler() if z < zmax - 500 and all(abs(z - H) > 300 for H in ilgili)}
    g.kotlar = sorted(kotlar)
    # derinlige gore kalem
    def kalem(d, k):
        if k == "mobilya":
            return 0.13, "#7a7a7a"
        if d < 1500:
            return 0.25, SIYAH
        if d < 8000:
            return 0.18, SIYAH
        if d < 18000:
            return 0.13, KOYU
        return 0.09, GRI
    dmin = min((t[0] for t in yuzler), default=0)
    adim = 0
    toplu = []
    for d, F, k, dm in yuzler:
        gor = F.difference(ortu) if not ortu.is_empty else F
        if gor.is_empty or gor.area < 50:
            continue
        lw, renk = kalem(d, k)
        # dolgu: cam acik gri, gorunuste derindeki yuzler hafif gri
        dolgu = None
        if k == "cam":
            dolgu = CAM_DOLGU
        elif k == "mobilya":
            dolgu = "#f4f4f4"
        elif not kesit and d - dmin > 2500:
            dolgu = "#f1f1f1" if d - dmin < 9000 else "#f7f7f7"
        if dolgu:
            poly_ciz(g, gor, lw=0, dolgu=dolgu, z=1 + 0.0, katman="YUZEY")
        kenar = F.boundary.difference(ortu.buffer(1)) if not ortu.is_empty else F.boundary
        hat_ciz(g, kenar, lw=lw, renk=renk, z=3, katman="GORUNEN" if d < 18000 else "UZAK")
        if k == "cam":  # dograma: ic kasa cizgisi ve genis camlarda orta kayit
            for cp in halkalar(F):
                x0, z0_, x1, z1_ = cp.bounds
                ic = box(x0 + 60, z0_ + 60, x1 - 60, z1_ - 60)
                cizgiler = [ic.boundary]
                if x1 - x0 > 1900:
                    xm = (x0 + x1) / 2
                    cizgiler.append(LineString([(xm, z0_ + 60), (xm, z1_ - 60)]))
                if z1_ - z0_ > 2400 and z0_ < 100:
                    cizgiler.append(LineString([(x0 + 60, 2200), (x1 - 60, 2200)]))
                for cz in cizgiler:
                    gz = cz.difference(ortu.buffer(1)) if not ortu.is_empty else cz
                    hat_ciz(g, gz, lw=0.09, renk=KOYU if d < 8000 else GRI, z=3, katman="DOGRAMA")
        toplu.append(F)
        adim += 1
        if adim % 40 == 0:
            ortu = unary_union([ortu] + toplu)
            toplu = []
        else:
            ortu = ortu.union(F)
    # gorunuste bina silueti kalin
    if not kesit and yuzler:
        siluet = unary_union([F for _, F, k, _ in yuzler if k != "mobilya"]).buffer(5).buffer(-5)
        hat_ciz(g, siluet, lw=0.35, z=4, katman="SILUET")
    # kesilenler en ustte
    if kesit:
        poly_ciz(g, poche, lw=0.5, dolgu=SIYAH, z=8, katman="KESIT")
        poly_ciz(g, mob_kes, lw=0.25, renk=SIYAH, dolgu="#cfcfcf", z=8, katman="KESIT_TEFRIS")
        for cp in halkalar(cam_kes):
            poly_ciz(g, cp, lw=0.18, dolgu="white", z=8, katman="KESIT_DOGRAMA")
    return g, L, zmax, poche


def zemin_ve_peyzaj(g, L, kesit, poche, h):
    """Zemin cizgisi, toprak taramasi, insan ve agac siluetleri."""
    s = OLCEK
    zg = -150
    g.cizgi([(-3000, zg), (L + 3000, zg)], lw=0.6, z=9, katman="ZEMIN")
    toprak = box(-3000, -1400, L + 3000, zg)
    if kesit and not poche.is_empty:
        toprak = toprak.difference(poche)
    poly_ciz(g, toprak, lw=0, dolgu="white", desen="////////", renk="#9a9a9a", z=0.5, katman="TOPRAK")
    alt = box(-3000, -1400, L + 3000, -1250)
    poly_ciz(g, alt, lw=0, dolgu="white", z=0.6, katman="TOPRAK")
    # bina disindaki bos araliklara insan ve agac
    rnd = random.Random(7 + len(h["ad"]))
    bina = poche if kesit else Polygon()
    p1, p2, n, r = hat_geo(h)
    mat = [r[0], r[1], n[0], n[1], -(p1[0] * r[0] + p1[1] * r[1]), -(p1[0] * n[0] + p1[1] * n[1])]
    izler = unary_union([affinity.affine_transform(b["iz"], mat) for b in R["binalar"]])
    on = izler.intersection(box(-1e6, -1e6, 1e6, 3000 if not kesit else 1)) if not kesit else izler.intersection(
        LineString([(-1e6, 0), (1e6, 0)]))
    dolu = []
    yatay_izler = unary_union([affinity.affine_transform(b["iz"], mat) for b in R["binalar"]])
    proj = []
    for gg in halkalar(yatay_izler.intersection(box(-1e6, 0, 1e6, 1e6))):
        x0, _, x1, _ = gg.bounds
        proj.append((x0, x1))
    bos = []
    nokt = sorted(proj)
    cur = -2500
    for a, b_ in nokt:
        if a > cur + 2500:
            bos.append((cur, a))
        cur = max(cur, b_)
    if L + 2500 > cur + 2500:
        bos.append((cur, L + 2500))
    for a, b_ in bos:
        w = b_ - a
        if w > 5500:
            agac(g, a + w * 0.45, zg, 7000 + rnd.random() * 2500, rnd)
        if w > 9000:
            agac(g, a + w * 0.8, zg, 5500 + rnd.random() * 2000, rnd)
        insan(g, a + min(w * 0.25, 1500) + 400, zg, rnd.randrange(4))
    # bina icinde birkac insan (kesitte)
    if kesit:
        for mk in R["mekanlar"]:
            mp = affinity.affine_transform(mk["poly"], mat)
            seg = mp.intersection(LineString([(-1e6, 0), (1e6, 0)]))
            if seg.is_empty or seg.length < 2500:
                continue
            x0, _, x1, _ = seg.bounds
            if mk["ad"].startswith("ATÖLYE") or mk["ad"] in ("GİRİŞ HOLÜ", "HOL", "SERGİ", "KORİDOR"):
                insan(g, x0 + (x1 - x0) * (0.3 + 0.4 * rnd.random()), 0, rnd.randrange(4))


INSANLAR = [
    # (x, y) normalize: yukseklik 1.0 (=1750 mm), genislik ~0.3; sade siluetler
    [(-.07, 0), (-.05, .45), (-.11, .47), (-.12, .78), (-.06, .84), (-.045, .87), (-.06, .93), (-.03, 1.0),
     (.03, 1.0), (.06, .93), (.045, .87), (.06, .84), (.12, .78), (.11, .47), (.05, .45), (.07, 0), (.02, 0),
     (0, .42), (-.02, 0)],
    [(-.10, 0), (-.04, .46), (-.09, .50), (-.13, .62), (-.10, .80), (-.05, .85), (-.05, .93), (-.02, 1.0),
     (.03, .99), (.05, .92), (.05, .85), (.10, .80), (.15, .66), (.10, .52), (.06, .47), (.13, .02), (.08, 0),
     (.02, .40), (-.04, 0)],
    [(-.06, 0), (-.05, .46), (-.10, .50), (-.09, .80), (-.04, .85), (-.04, .93), (0, .99), (.04, .93), (.04, .85),
     (.09, .80), (.20, .70), (.18, .66), (.09, .72), (.10, .50), (.05, .46), (.06, 0), (.015, 0), (0, .40),
     (-.015, 0)],
    [(-.08, 0), (-.04, .44), (-.13, .44), (-.11, .76), (-.05, .83), (-.05, .92), (-.02, .98), (.03, .98), (.05, .92),
     (.05, .83), (.11, .76), (.13, .44), (.04, .44), (.08, 0), (.03, 0), (0, .38), (-.03, 0)],
]


def insan(g, x, z, i):
    H = 1720
    pts = [(x + px * H, z + py * H) for px, py in INSANLAR[i % len(INSANLAR)]]
    g.cizgi(pts, lw=0.09, renk="#8c8c8c", kapali=True, dolgu="#cfcfcf", z=7, katman="INSAN")


def agac(g, x, z, H, rnd):
    """Ince cizgili, dallanan agac (tac dairesel hacim)."""
    kw = dict(lw=0.09, renk="#8a8a8a", z=0.9, katman="AGAC")
    gov = H * 0.42
    g.cizgi([(x - 70, z), (x - 50, z + gov), (x + 50, z + gov), (x + 70, z)], lw=0.13, renk="#8a8a8a",
            kapali=True, dolgu="white", z=0.9, katman="AGAC")
    R_ = H * 0.33
    cx, cy = x, z + H - R_
    pts = []
    for i in range(60):
        a = 2 * math.pi * i / 60
        rr = R_ * (0.9 + 0.1 * math.sin(a * 7 + rnd.random()) + 0.05 * rnd.random())
        pts.append((cx + rr * math.cos(a) * 1.05, cy + rr * math.sin(a) * 0.95))
    g.cizgi(pts, kapali=True, dolgu="#ffffff", **{**kw, "lw": 0.13})
    # dallar
    def dal(p, a, l, d):
        if d == 0 or l < 250:
            return
        q = (p[0] + l * math.cos(a), p[1] + l * math.sin(a))
        if Point(q).distance(Point(cx, cy)) > R_ * 0.92:
            return
        g.cizgi([p, q], **kw)
        for da in (-0.45, 0.4):
            dal(q, a + da + (rnd.random() - 0.5) * 0.3, l * 0.68, d - 1)
    dal((x, z + gov), math.pi / 2, H * 0.22, 5)


def kot_kolonu(g, L, kotlar, sol=True):
    s = OLCEK
    x = -3800 if sol else L + 3800
    onceki = None
    for z in sorted(kotlar):
        kay = 0
        if onceki is not None and z - onceki < 4 * s:
            kay = 4
        U.kesit_kotu(g, x, z, z, h=2.5, cizgi_bas=-400 if sol else None, yazi_kay=kay)
        onceki = z


def yukseklik_zinciri(g, L, kotlar):
    s = OLCEK
    x = L + 2400
    ks = sorted(set(kotlar))
    for a, b_ in zip(ks, ks[1:]):
        olcu_cizgi(g, (x, b_), (x, a)) if False else olcu_cizgi(g, (x, a), (x, b_))


def mekan_etiketleri(g, h):
    p1, p2, n, r = hat_geo(h)
    mat = [r[0], r[1], n[0], n[1], -(p1[0] * r[0] + p1[1] * r[1]), -(p1[0] * n[0] + p1[1] * n[1])]
    for mk in R["mekanlar"]:
        mp = affinity.affine_transform(mk["poly"], mat)
        seg = mp.intersection(LineString([(-1e6, 0), (1e6, 0)]))
        if seg.is_empty or seg.length < 1400:
            continue
        en = max(getattr(seg, "geoms", [seg]), key=lambda q: q.length)
        x0, _, x1, _ = en.bounds
        h_ = 2.5 if (x1 - x0) > 2500 else 2.0
        g.yazi((x0 + x1) / 2, 3300, mk["ad"], h=h_, kalin=True, z=30, katman="MEKAN")


def kesit_kotlari():
    ks = {0, 4500, 7600, 10700, -150}
    for b in R["binalar"]:
        for _, H in b["parcalar"]:
            ks.add(H)
    return ks


def kesit_paftasi(hatlar, cizim_adi, no):
    gen, yuk = 841, 594
    fig, kg = pafta(gen, yuk, cizim_adi, "1/100", no)
    ust = [470, 205]
    for i, h in enumerate(hatlar):
        g, L, zmax, poche = kesit_cizimi(h)
        kesit = h["tur"] == "kesit"
        zemin_ve_peyzaj(g, L, kesit, poche, h)
        if kesit:
            mekan_etiketleri(g, h)
        # sadece hatta gorunen bina yukseklikleri
        kot_kolonu(g, L, g.kotlar)
        # cizim alani
        py = ust[i] - 150
        gw = (L + 6500 + 3000) / OLCEK
        px = 35 + max(0, (600 - gw) / 2)
        ax = eksen(fig, gen, yuk, px, py, gw, 175, -6500, -2200)
        g.mpl(ax)
        ad = f"{h['ad']}-{h['ad']} KESİTİ" if kesit else f"{U.pusula(-hat_geo(h)[2][0], -hat_geo(h)[2][1])} GÖRÜNÜŞÜ"
        baslik(kg, px + 5, py - 4, ad, h.get("not"))
        dosya = (f"kesit_{h['ad']}-{h['ad']}_1-100.dxf" if kesit else
                 f"gorunus_{h['ad']}_1-100.dxf")
        g.dxf(os.path.join(CIKTI, dosya))
    anahtar(kg, 650, 130, 160, hatlar)
    kuzey_oku(kg, 800, 545, r=10)
    olcek_cubugu(kg, 655, 100, OLCEK, [0, 1, 2, 5, 10])
    return fig


def main():
    sayfalar = [("pafta_P-01_zemin_kat_plani", plan_paftasi())]
    ks = [h for h in M["hatlar"] if h["tur"] == "kesit"]
    gs = [h for h in M["hatlar"] if h["tur"] == "gorunus"]
    sayfalar.append(("pafta_K-01_kesitler", kesit_paftasi(ks, "KESİTLER A-A, B-B", "K-01")))
    sayfalar.append(("pafta_G-01_gorunusler", kesit_paftasi(gs, "GÖRÜNÜŞLER", "G-01")))
    with PdfPages(os.path.join(CIKTI, "paftalar_1-100.pdf")) as pdf:
        for ad, fig in sayfalar:
            pdf.savefig(fig)
            fig.savefig(os.path.join(CIKTI, ad + ".png"), dpi=110)
            plt.close(fig)
    print("tamam:", CIKTI)


if __name__ == "__main__":
    main()
