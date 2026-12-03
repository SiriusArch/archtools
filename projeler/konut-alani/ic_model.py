"""model.json "mimari" bolumunden zemin kat yerlesimini ve 3B eleman (prizma) modelini kurar.

Tek kaynak: model.json (bina izleri SketchUp kutlelerinden, yerlesim "mimari" bolumunden).
kur() -> dict: binalar, duvarlar (plan icin 2B), aciklilar, kolonlar, merdivenler, asansorler,
mobilyalar, mekanlar ve prizmalar (kesit/gorunus icin: poligon, z0, z1, kategori).
"""
import json
import math
import os

from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

KOK = os.path.dirname(os.path.abspath(__file__))
M = json.load(open(os.path.join(KOK, "model.json"), encoding="utf-8"))
A = M["mimari"]
V = json.load(open(os.path.join(KOK, M["kaynak"]), encoding="utf-8"))
TAS = set(M["tasarim_katmanlari"])
DIS = A["duvar"]["dis"]
ZEMIN_H = A["kat"]["zemin"]
NORMAL_H = A["kat"]["normal"]
DOS = A["kat"]["doseme"]


class Cerceve:
    def __init__(self, o, aci):
        self.o = o
        self.a = math.radians(aci)
        self.u = (math.cos(self.a), math.sin(self.a))
        self.v = (-math.sin(self.a), math.cos(self.a))

    def w(self, p):
        return (self.o[0] + p[0] * self.u[0] + p[1] * self.v[0], self.o[1] + p[0] * self.u[1] + p[1] * self.v[1])

    def yon(self, s):
        sg = -1 if s[0] == "-" else 1
        e = self.u if s[1] == "u" else self.v
        return (sg * e[0], sg * e[1])


CF = {k: Cerceve(d["o"], d["aci"]) for k, d in A["cerceveler"].items()}


def dikdortgen(c, e, w, d):
    """merkez c, uzun eksen e (birim), genislik w (e boyunca), derinlik d."""
    n = (-e[1], e[0])
    return Polygon([(c[0] + sx * e[0] * w / 2 + sy * n[0] * d / 2, c[1] + sx * e[1] * w / 2 + sy * n[1] * d / 2)
                    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))])


def sivri_temizle(g):
    """kisa kenarli sivri cikintilari (kutle modelindeki kucuk hatalari) siler."""
    if g.geom_type != "Polygon":
        return g
    p = list(g.exterior.coords)[:-1]
    degisti = True
    while degisti and len(p) > 4:
        degisti = False
        for i in range(len(p)):
            a, b, c = p[i - 1], p[i], p[(i + 1) % len(p)]
            l1, l2 = math.dist(a, b), math.dist(b, c)
            v1 = ((a[0] - b[0]) / l1, (a[1] - b[1]) / l1)
            v2 = ((c[0] - b[0]) / l2, (c[1] - b[1]) / l2)
            aci = math.degrees(math.acos(max(-1, min(1, v1[0] * v2[0] + v1[1] * v2[1]))))
            capraz = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
            disbukey = (capraz > 0) == g.exterior.is_ccw
            if disbukey and aci < 80 and min(l1, l2) < 700:
                del p[i]
                degisti = True
                break
    return Polygon(p)


def seviyeler():
    return [0, ZEMIN_H, ZEMIN_H + NORMAL_H, ZEMIN_H + 2 * NORMAL_H, ZEMIN_H + 3 * NORMAL_H]


def kur():
    # ---- bina izleri ve cati parcalari
    catilar = []
    for f in V["yuzler"]:
        if f["m"] in TAS and len({round(p[2]) for p in f["o"]}) == 1 and f["o"][0][2] > 100:
            catilar.append((Polygon([p[:2] for p in f["o"]]), f["o"][0][2]))
    birlesik = unary_union([c for c, _ in catilar]).buffer(50, join_style=2).buffer(-50, join_style=2)
    binalar = []
    for g in sorted(birlesik.geoms, key=lambda g: (g.centroid.x > 0, g.centroid.y)):
        g = sivri_temizle(g.simplify(30).buffer(-120, join_style=2).buffer(120, join_style=2, mitre_limit=10).simplify(30))
        if g.geom_type != "Polygon":
            g = max(g.geoms, key=lambda q: q.area)
        kod = "B1" if g.centroid.x < 0 else ("B3" if g.centroid.y > 9000 else "B2")
        parcalar = [(c, h) for c, h in catilar if c.intersection(g).area > 1e6]
        binalar.append({"kod": kod, "iz": g, "parcalar": parcalar, "H": max(h for _, h in parcalar)})
    binalar.sort(key=lambda b: b["kod"])
    adlar = {"B1": "BİNA 1", "B2": "BİNA 2", "B3": "BİNA 3"}
    for b in binalar:
        b["ad"] = adlar[b["kod"]]
        b["ic"] = b["iz"].buffer(-DIS, join_style=2)

    def bina_of(pt):
        P = Point(pt)
        return min(binalar, key=lambda b: b["iz"].distance(P))

    def kat_izi(b, z):
        ps = [c for c, h in b["parcalar"] if h >= z + 2500]
        if not ps:
            return None
        return unary_union(ps).buffer(50, join_style=2).buffer(-50, join_style=2).intersection(b["iz"].buffer(1))

    # ---- bolmeler
    bolmeler = []
    for d in A["bolmeler"]:
        cf = CF[d["c"]]
        a, bb = cf.w(d["a"]), cf.w(d["b"])
        bn = bina_of(((a[0] + bb[0]) / 2, (a[1] + bb[1]) / 2))
        L = LineString([a, bb])
        poly = L.buffer(d["t"] / 2, cap_style=3, join_style=2).intersection(bn["iz"].buffer(-1))
        bolmeler.append({"poly": poly, "hat": L.intersection(bn["iz"]), "t": d["t"], "h": d.get("h"), "bina": bn["kod"]})

    # asansor kuyulari (her kat)
    asansorler = []
    for d in A["asansorler"]:
        cf = CF[d["c"]]
        o = d["o"]
        kut = Polygon([cf.w(p) for p in ((o[0], o[1]), (o[0] + d["w"], o[1]), (o[0] + d["w"], o[1] + d["d"]), (o[0], o[1] + d["d"]))])
        ic = kut.buffer(-200, join_style=2)
        # kapi: kapi kenarinin ortasi
        sx = {"-v": (o[0] + d["w"] / 2, o[1]), "+v": (o[0] + d["w"] / 2, o[1] + d["d"]),
              "-u": (o[0], o[1] + d["d"] / 2), "+u": (o[0] + d["w"], o[1] + d["d"] / 2)}[d["kapi"]]
        e = cf.u if d["kapi"][1] == "v" else cf.v
        kapi = dikdortgen(cf.w(sx), e, 900, 500)
        bn = bina_of(cf.w((o[0] + d["w"] / 2, o[1] + d["d"] / 2)))
        asansorler.append({"kutu": kut, "ic": ic, "duvar": kut.difference(ic), "kapi": kapi, "ust": d["ust"],
                           "e": cf.u, "bina": bn["kod"]})

    # ---- aciklik yerlestirme: en yakin duvar eksenine oturt
    eksenler = []  # (LineString segment, kalinlik, tur, bina)
    for b in binalar:
        r = list(b["iz"].buffer(-DIS / 2, join_style=2).exterior.coords)
        for p, q in zip(r, r[1:]):
            if math.dist(p, q) > 50:
                eksenler.append((LineString([p, q]), DIS, "dis", b["kod"]))
    for bl in bolmeler:
        h = bl["hat"]
        for s in getattr(h, "geoms", [h]):
            eksenler.append((s, bl["t"], "ic", bl["bina"]))

    def oturt(cf, p, w=0):
        P = Point(cf.w(p))
        seg, t, tur, bk = min((s for s in eksenler if s[0].length >= w * 0.9), key=lambda s: s[0].distance(P))
        c = seg.interpolate(seg.project(P))
        (x0, y0), (x1, y1) = seg.coords[0], seg.coords[-1]
        L = math.hypot(x1 - x0, y1 - y0)
        e = ((x1 - x0) / L, (y1 - y0) / L)
        return (c.x, c.y), e, t, tur, bk

    aciklar = []
    for d in A["pencereler"]:
        cf = CF[d["c"]]
        c, e, t, tur, bk = oturt(cf, d["p"], d["w"])
        aciklar.append({"tur": "pencere", "c": c, "e": e, "t": t, "w": d["w"], "z0": d["esik"], "z1": d["ust"],
                        "rect": dikdortgen(c, e, d["w"], t + 60), "duvar": tur, "bina": bk})
    for d in A["kapilar"]:
        cf = CF[d["c"]]
        c, e, t, tur, bk = oturt(cf, d["p"], d["w"])
        n = (-e[1], e[0])
        sw = cf.yon(d["sw"])
        if n[0] * sw[0] + n[1] * sw[1] < 0:
            n = (-n[0], -n[1])
        mente = 1
        if "mente" in d:
            mv = cf.yon(d["mente"])
            mente = 1 if e[0] * mv[0] + e[1] * mv[1] > 0 else -1
        aciklar.append({"tur": "kapi", "c": c, "e": e, "n": n, "t": t, "w": d["w"], "z0": 0, "z1": d["h"],
                        "mente": mente, "cift": d.get("cift", False), "rect": dikdortgen(c, e, d["w"], t + 60),
                        "duvar": tur, "bina": bk, "cam": tur == "dis"})

    # ---- kolonlar
    kolonlar = []
    kb = A["kolon"]["boyut"]
    for b in binalar:
        s = b["iz"].simplify(150)
        r = list(s.exterior.coords)[:-1]
        ic150 = b["iz"].buffer(-kb / 2, join_style=2)
        adaylar = []
        n = len(r)
        for i in range(n):
            p0, p1, p2 = r[i - 1], r[i], r[(i + 1) % n]
            a1 = math.atan2(p1[1] - p0[1], p1[0] - p0[0])
            a2 = math.atan2(p2[1] - p1[1], p2[0] - p1[0])
            don = abs((a2 - a1 + math.pi) % (2 * math.pi) - math.pi)
            if don > math.radians(20):
                q = ic150.exterior.interpolate(ic150.exterior.project(Point(p1)))
                adaylar.append(((q.x, q.y), a2))
            L = math.dist(p1, p2)
            k = math.ceil(L / A["kolon"]["aralik_maks"])
            for j in range(1, k):
                t = j / k
                q = (p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t)
                q = ic150.exterior.interpolate(ic150.exterior.project(Point(q)))
                adaylar.append(((q.x, q.y), a2))
        secilen = []
        for (q, a) in adaylar:
            e = (math.cos(a), math.sin(a))
            kare = dikdortgen(q, e, kb, kb)
            for kay in (0, 500, -500, 900, -900, 1400, -1400):
                k2 = dikdortgen((q[0] + e[0] * kay, q[1] + e[1] * kay), e, kb, kb)
                if (not any(k2.intersects(o["rect"]) for o in aciklar) and b["iz"].contains(k2)
                        and b["iz"].exterior.distance(k2.centroid) < 400):
                    kare = k2
                    break
            else:
                continue
            if any(kare.centroid.distance(s2.centroid) < 1200 for s2 in secilen):
                continue
            secilen.append(kare)
        for kare in secilen:
            kolonlar.append({"poly": kare, "bina": b["kod"]})

    # ---- merdivenler
    merdivenler = []
    for d in A["merdivenler"]:
        cf = CF[d["c"]]
        o = d["o"]
        en, boy = d["en"], d["boy"]
        kol = (en - 100) / 2
        ilk_dogu = d["ilk"] == "dogu"
        u1 = (o[0] + kol + 100, o[0] + en) if ilk_dogu else (o[0], o[0] + kol)
        u2 = (o[0], o[0] + kol) if ilk_dogu else (o[0] + kol + 100, o[0] + en)
        kutu = Polygon([cf.w(p) for p in ((o[0], o[1]), (o[0] + en, o[1]), (o[0] + en, o[1] + boy), (o[0], o[1] + boy))])
        bn = bina_of(kutu.centroid.coords[0])
        lv = seviyeler()
        katlar = []
        for z0 in d["katlar"]:
            i = lv.index(z0)
            H = lv[i + 1] - z0
            nr = math.ceil(H / 175)
            r = H / nr
            n1 = math.ceil(nr / 2)
            n2 = nr - n1
            sah = kol
            vL = o[1] + boy - sah
            s1 = vL - (n1 - 1) * 280
            basamak = []
            for k in range(1, n1):
                rect = Polygon([cf.w(p) for p in ((u1[0], s1 + (k - 1) * 280), (u1[1], s1 + (k - 1) * 280),
                                                   (u1[1], s1 + k * 280), (u1[0], s1 + k * 280))])
                basamak.append((rect, z0 + k * r, 1, k))
            sahanlik = Polygon([cf.w(p) for p in ((o[0], vL), (o[0] + en, vL), (o[0] + en, o[1] + boy), (o[0], o[1] + boy))])
            for k in range(1, n2):
                rect = Polygon([cf.w(p) for p in ((u2[0], vL - k * 280), (u2[1], vL - k * 280),
                                                   (u2[1], vL - (k - 1) * 280), (u2[0], vL - (k - 1) * 280))])
                basamak.append((rect, z0 + (n1 + k) * r, 2, k))
            s2 = vL - (n2 - 1) * 280
            bosluk = Polygon([cf.w(p) for p in ((o[0], s2), (o[0] + en, s2), (o[0] + en, o[1] + boy), (o[0], o[1] + boy))])
            katlar.append({"z0": z0, "H": H, "r": r, "n1": n1, "n2": n2, "basamak": basamak, "sahanlik": sahanlik,
                           "sahanlik_z": z0 + n1 * r, "bosluk": bosluk, "s1": s1})
        merdivenler.append({"kutu": kutu, "cf": d["c"], "o": o, "en": en, "boy": boy, "u1": u1, "u2": u2, "vL": o[1] + boy - kol,
                            "katlar": katlar, "bina": bn["kod"]})

    # ---- mobilyalar (masa basina 4 tabure)
    mobilyalar = []
    for d in A["mobilyalar"]:
        cf = CF[d["c"]]
        c = cf.w(d["p"])
        a = cf.a + math.radians(d.get("aci", 0))
        e = (math.cos(a), math.sin(a))
        mobilyalar.append({"tip": d["tip"], "c": c, "e": e, "w": d["w"], "d": d["d"], "h": d["h"],
                           "poly": dikdortgen(c, e, d["w"], d["d"])})
        if d["tip"] == "masa":
            n = (-e[1], e[0])
            for sx in (-0.27, 0.27):
                for sy in (-1, 1):
                    q = (c[0] + e[0] * d["w"] * sx + n[0] * sy * (d["d"] / 2 + 260),
                         c[1] + e[1] * d["w"] * sx + n[1] * sy * (d["d"] / 2 + 260))
                    mobilyalar.append({"tip": "tabure", "c": q, "e": e, "w": 360, "d": 360, "h": 450,
                                       "poly": Point(q).buffer(180, 16)})

    # ---- mekanlar
    for b in binalar:
        kes = [bl["poly"] for bl in bolmeler if bl["bina"] == b["kod"] and bl["t"] > 50]
        kes += [a_["kutu"] for a_ in asansorler if a_["bina"] == b["kod"]]
        b["odalar"] = list(getattr(b["ic"].difference(unary_union(kes)) if kes else b["ic"], "geoms",
                                   [b["ic"].difference(unary_union(kes)) if kes else b["ic"]]))
    mekanlar = []
    for d in A["mekanlar"]:
        cf = CF[d["c"]]
        p = Point(cf.w(d["p"]))
        bn = bina_of(p.coords[0])
        oda = min(bn["odalar"], key=lambda o: o.distance(p))
        if "kes" in d:  # acik planli alani sanal bir cizgiyle bol
            from shapely.ops import split
            parcalar = split(oda, LineString([cf.w(d["kes"][0]), cf.w(d["kes"][1])]))
            oda = min(parcalar.geoms, key=lambda o: o.distance(p))
        mekanlar.append({"ad": d["ad"], "p": p.coords[0], "poly": oda, "alan": oda.area / 1e6, "bina": bn["kod"]})

    # ---- 2B plan duvarlari (z = +1.20 kesit)
    kesik = [o["rect"] for o in aciklar if o["z0"] < 1200 < o["z1"]]
    for a_ in asansorler:
        kesik.append(a_["kapi"])
    plan_duvar = []
    for b in binalar:
        plan_duvar.append(b["iz"].difference(b["ic"]).difference(unary_union(kesik)))
    for bl in bolmeler:
        plan_duvar.append(bl["poly"].difference(unary_union(kesik)))
    for a_ in asansorler:
        plan_duvar.append(a_["duvar"].difference(a_["kapi"]))

    # ---- 3B prizmalar
    prz = []

    def ekle(poly, z0, z1, k, grup):
        if poly.is_empty or z1 - z0 < 1:
            return
        for g in getattr(poly, "geoms", [poly]):
            if g.area > 100:
                prz.append({"poly": g, "z0": z0, "z1": z1, "k": k, "id": len(prz), "grup": grup})

    def duvar_bantli(poly, z0, z1, delikler, grup):
        """delikler: (rect, za, zb) mutlak z; poligonu z bantlarina bol."""
        kirik = sorted({z0, z1} | {z for _, za, zb in delikler for z in (za, zb) if z0 < z < z1})
        for za, zb in zip(kirik, kirik[1:]):
            aktif = [r for r, a_, b_ in delikler if a_ <= za and b_ >= zb]
            ekle(poly.difference(unary_union(aktif)) if aktif else poly, za, zb, "duvar", grup)

    lv = seviyeler()
    for b in binalar:
        for i, z in enumerate(lv[:-1]):
            iz = b["iz"] if z == 0 else kat_izi(b, z)
            if iz is None or iz.is_empty:
                continue
            ic = iz.buffer(-DIS, join_style=2)
            halka = iz.difference(ic)
            z_ust = lv[i + 1]
            # acikliklar: zeminde tanimli, ust katlarda otomatik
            if z == 0:
                dl = [(o["rect"], o["z0"], o["z1"]) for o in aciklar if o["duvar"] == "dis" and o["bina"] == b["kod"]]
                camlar = [o for o in aciklar if o["duvar"] == "dis" and o["bina"] == b["kod"]]
            else:
                dl, camlar = [], []
                rr = list(iz.buffer(-DIS / 2, join_style=2).exterior.coords)
                for p, q in zip(rr, rr[1:]):
                    L = math.dist(p, q)
                    if L < 2600:
                        continue
                    e = ((q[0] - p[0]) / L, (q[1] - p[1]) / L)
                    nn = max(1, int((L - 800) // 3000))
                    for j in range(nn):
                        t = (j + 0.5) / nn
                        c = (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
                        rect = dikdortgen(c, e, 1500, DIS + 60)
                        if any(rect.intersects(a_["kutu"]) for a_ in asansorler):
                            continue
                        dl.append((rect, z + 900, z + 2500))
                        camlar.append({"tur": "pencere", "c": c, "e": e, "t": DIS, "w": 1500, "z0": z + 900, "z1": z + 2500})
            for parca, H in b["parcalar"]:
                if H < z + 2500:
                    continue
                zt = min(z_ust, H)
                duvar_bantli(halka.intersection(parca.buffer(30, join_style=2)), z, zt, dl, b["kod"])
            for o in camlar:
                kal = 40 if o["tur"] == "kapi" else 30
                ekle(dikdortgen(o["c"], o["e"], o["w"], kal), o["z0"], o["z1"], "cam", b["kod"])
                # dograma (kasa) cizgileri icin ince yatay kayit
            # doseme
            delik = [m["katlar"][0]["bosluk"] for m in merdivenler if m["bina"] == b["kod"]] if z > 0 else []
            for m in merdivenler:
                for kk in m["katlar"]:
                    if kk["z0"] + kk["H"] == z and m["bina"] == b["kod"]:
                        delik.append(kk["bosluk"])
            delik += [a_["ic"] for a_ in asansorler if a_["bina"] == b["kod"] and z > 0]
            taban = iz if z > 0 else b["iz"]
            ekle(taban.difference(unary_union(delik)) if delik else taban, z - (DOS if z > 0 else 400), z, "doseme", b["kod"])
        # cati dosemeleri
        for parca, H in b["parcalar"]:
            p2 = parca.intersection(b["iz"].buffer(1))
            ekle(p2, H - DOS, H, "doseme", b["kod"])
            # parapet: cati kenarinda 30 cm yuksek, 20 cm kalin
        # kolonlar (her kat)
        for k in kolonlar:
            if k["bina"] != b["kod"]:
                continue
            for i, z in enumerate(lv[:-1]):
                iz = b["iz"] if z == 0 else kat_izi(b, z)
                if iz is None or not iz.buffer(10).contains(k["poly"]):
                    continue
                Htop = max(H for parca, H in b["parcalar"] if parca.buffer(10).intersects(k["poly"]))
                ekle(k["poly"], z, min(lv[i + 1], Htop), "kolon", b["kod"])
    # ic bolmeler (zemin)
    for bl in bolmeler:
        h = bl["h"] or (ZEMIN_H - DOS)
        dl = [(o["rect"], o["z0"], o["z1"]) for o in aciklar if o["duvar"] == "ic"]
        duvar_bantli(bl["poly"], 0, h, dl, bl["bina"])
    for o in aciklar:
        if o["tur"] == "kapi" and o["duvar"] == "ic":
            ekle(dikdortgen(o["c"], o["e"], o["w"], 40), 0, o["z1"], "kapi", o["bina"])
    # asansor kuyusu
    for a_ in asansorler:
        for i, z in enumerate(lv[:-1]):
            if z >= a_["ust"]:
                break
            zt = min(lv[i + 1], a_["ust"])
            duvar_bantli(a_["duvar"], z, zt, [(a_["kapi"], z, z + 2100)], a_["bina"])
            ekle(dikdortgen(a_["kapi"].centroid.coords[0], a_["e"], 900, 40), z, z + 2100, "kapi", a_["bina"])
    # merdivenler
    for m in merdivenler:
        for kk in m["katlar"]:
            for rect, zt, kol, k in kk["basamak"]:
                ekle(rect, zt - kk["r"] - 160, zt, "merdiven", m["bina"])
            ekle(kk["sahanlik"], kk["sahanlik_z"] - 200, kk["sahanlik_z"], "merdiven", m["bina"])
    # mobilya
    for mb in mobilyalar:
        t = mb["tip"]
        if t == "masa":
            ekle(mb["poly"], mb["h"] - 40, mb["h"], "mobilya", "m")
            n = (-mb["e"][1], mb["e"][0])
            for sx in (-1, 1):
                for sy in (-1, 1):
                    q = (mb["c"][0] + mb["e"][0] * sx * (mb["w"] / 2 - 80) + n[0] * sy * (mb["d"] / 2 - 80),
                         mb["c"][1] + mb["e"][1] * sx * (mb["w"] / 2 - 80) + n[1] * sy * (mb["d"] / 2 - 80))
                    ekle(dikdortgen(q, mb["e"], 60, 60), 0, mb["h"] - 40, "mobilya", "m")
        elif t == "tabure":
            ekle(mb["poly"], 0, mb["h"], "mobilya", "m")
        elif t == "lavabo":
            ekle(mb["poly"], 650, 850, "mobilya", "m")
        elif t == "pisuar":
            ekle(mb["poly"], 400, 1000, "mobilya", "m")
        else:
            ekle(mb["poly"], 0, mb["h"], "mobilya", "m")

    return {"binalar": binalar, "bolmeler": bolmeler, "aciklar": aciklar, "kolonlar": kolonlar,
            "merdivenler": merdivenler, "asansorler": asansorler, "mobilyalar": mobilyalar, "mekanlar": mekanlar,
            "plan_duvar": unary_union(plan_duvar), "prizmalar": prz, "kat_izi": kat_izi, "CF": CF}


if __name__ == "__main__":
    R = kur()
    print("binalar", [(b["kod"], round(b["iz"].area / 1e6, 1), b["H"]) for b in R["binalar"]])
    print("kolon", len(R["kolonlar"]), "aciklik", len(R["aciklar"]), "prizma", len(R["prizmalar"]))
    for m in R["mekanlar"]:
        print(f'{m["bina"]} {m["ad"]:12s} {m["alan"]:6.2f} m2')
    for m in R["merdivenler"]:
        print("merdiven", m["bina"], [(k["z0"], k["n1"], k["n2"], round(k["r"])) for k in m["katlar"]])
