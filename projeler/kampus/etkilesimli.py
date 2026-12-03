"""Kampus etkilesimli plan / duzenleme sayfasi (tek HTML).

Kullanim: python3 etkilesimli.py v3
Girdi : model.json (arazi + yerlesim), kaynak/arazi_yerel.json (cevre)
Cikti : cikti/<surum>/etkilesimli_plan.html

Sayfada kullanici pavyon koselerini, bolmeleri, kapi-pencereyi, mekan adlarini, WC cekirdeklerini
tasir; not igneleri birakir; kesit/gorunus hatti cizer. "Claude'a gonder" durumu artifact
veritabanina yazar: duzenleme/guncel (tum plan) ve hatlar/guncel (yalniz hatlar).
"""
import json
import math
import os
import sys

from shapely.geometry import LineString, Point, Polygon, shape

PD = os.path.dirname(os.path.abspath(__file__))
surum = sys.argv[1] if len(sys.argv) > 1 else "v3"
M = json.load(open(os.path.join(PD, "model.json"), encoding="utf-8"))
A = json.load(open(os.path.join(PD, "kaynak", "arazi_yerel.json"), encoding="utf-8"))
Y = M["yerlesim"]
R = lambda v: int(round(v))
RP = lambda p: [R(p[0]), R(p[1])]

# --- duvar segmentleri (kapi/pencere yonu icin)
seg = []
for pv in Y["pavyonlar"]:
    o = pv["poly"]
    seg += [LineString([o[i], o[(i + 1) % len(o)]]) for i in range(len(o))]
seg += [LineString(b["p"]) for b in Y["bolmeler"] if b["tip"] != "sanal"]


def aci(p):
    P = Point(p)
    s = min(seg, key=lambda g: g.distance(P))
    (x1, y1), (x2, y2) = s.coords[0], s.coords[-1]
    return math.degrees(math.atan2(y2 - y1, x2 - x1))


# --- cekirdek gruplari: yerlesim.py'deki cagrilarla ayni
CEK = {"C5": ((9700, -10820), (0, 1), (1, 0)), "D4": ((9700, -3380), (0, 1), (1, 0)),
       "E3": ((1500, 14700), (-1, 0), (0, 1)), "F5": ((-9700, -1080), (0, -1), (-1, 0))}
cekirdekler, cek_poly = [], {}
for kod, (O, u, v) in CEK.items():
    P = lambda a, b: [O[0] + a * u[0] + b * v[0], O[1] + a * u[1] + b * v[1]]
    cek_poly[kod] = Polygon([P(-60, -700), P(7260, -700), P(7260, 5000), P(-60, 5000)])
    cekirdekler.append({"kod": kod, "O": list(O), "u": list(u), "v": list(v),
                        "poly": [RP(P(0, 0)), RP(P(7200, 0)), RP(P(7200, 4700)), RP(P(0, 4700))]})
pav_poly = {pv["kod"]: Polygon(pv["poly"]) for pv in Y["pavyonlar"]}


def grup(p, cek_once=True):
    P = Point(p)
    if cek_once:
        for k, g in cek_poly.items():
            if g.covers(P):
                return k
    best, d = None, 1e18
    for k, g in pav_poly.items():
        dd = g.distance(P)
        if dd < d:
            best, d = k, dd
    return best if d < 1500 else "-"


def orta(pts):
    return [sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)]


bolmeler = []
for b in Y["bolmeler"]:
    g = grup(orta(b["p"]))
    # cekirdek icindeki bolme: her iki ucu da cekirdekte olmali
    if g in cek_poly and not all(cek_poly[g].covers(Point(q)) for q in b["p"]):
        g = grup(orta(b["p"]), False)
    bolmeler.append({"p": [RP(q) for q in b["p"]], "tip": b["tip"], "k": b["k"], "g": g})
mekanlar = [{"ad": m["ad"], "kod": m["kod"], "p": RP(m["p"]), "kucuk": m["kucuk"], "g": grup(m["p"])} for m in Y["mekanlar"]]
kapilar = []
for k in Y["kapilar"]:
    a = aci(k["p"])
    tx, ty = math.cos(math.radians(a)), math.sin(math.radians(a))
    sx, sy = k["sw"][0] - k["p"][0], k["sw"][1] - k["p"][1]
    yan = 1 if (-ty * sx + tx * sy) >= 0 else -1
    kapilar.append({"p": RP(k["p"]), "w": k["w"], "a": round(a, 2), "yan": yan, "tip": k["tip"],
                    "mentese": k.get("mentese", "-"), "g": grup(k["p"])})
pencereler = [{"p": RP(p["p"]), "w": p["w"], "a": round(aci(p["p"]), 2), "g": grup(p["p"])} for p in Y["pencereler"]]
tefris = []
for t in Y["tefris"]:
    c = t.get("c") or orta(t["p"])
    d = dict(t)
    d["g"] = grup(c)
    tefris.append(d)

# --- cevre (parselin 12 m cevresi)
kutu = Polygon([(-34000, -40000), (34000, -40000), (34000, 40000), (-34000, 40000)])
cevre_yol = []
yg = shape(A["yollar"]).intersection(kutu)
for p in getattr(yg, "geoms", [yg]):
    if p.geom_type == "Polygon":
        cevre_yol.append({"o": [RP(c) for c in p.exterior.coords[:-1]],
                          "i": [[RP(c) for c in r.coords[:-1]] for r in p.interiors]})
binalar = []
for b in A["binalar"]:
    g = Polygon(b["poly"])
    if g.intersects(kutu):
        g = g.intersection(kutu)
        if g.geom_type == "Polygon":
            binalar.append({"o": [RP(c) for c in g.exterior.coords[:-1]], "h": b.get("h", 0)})

YUK = {"A": 4200, "B": 4800, "C": 3900, "D": 4200, "E": 5400, "F": 3600}
V = {
    "proje": "kampus", "surum": surum, "baslik": "Atölye ve Konaklama Kampüsü",
    "parsel": M["arazi"]["parsel"], "akslar": M["arazi"]["sokak_akslari"],
    "girisler": [{"ad": g["ad"], "p": [g["x"], g["y"]], "yon": g["yon"], "kademe": g["kademe"], "pah": g["pah_mm"]}
                 for g in M["arazi"]["girisler"]],
    "yollar": cevre_yol, "binalar": binalar,
    "pavyonlar": [{"kod": p["kod"], "ad": p["ad"], "poly": [RP(q) for q in p["poly"]], "h": YUK.get(p["kod"], 3600)}
                  for p in Y["pavyonlar"]],
    "cekirdekler": cekirdekler, "bolmeler": bolmeler, "mekanlar": mekanlar, "kapilar": kapilar,
    "pencereler": pencereler, "tefris": tefris,
    "acik": {"avlu": Y["acik"]["avlu"], "gecit": Y["acik"]["gecit"], "park": Y["acik"]["park"],
             "galeri": Y["acik"]["galeri"]},
    "kotlar": Y["kotlar"], "program": None, "hatlar": M.get("hatlar", []), "notlar": [],
    "dis": Y["dis_duvar"],
}
pj = os.path.join(PD, "program.json")
if os.path.exists(pj):
    P = json.load(open(pj, encoding="utf-8"))
    prog = {}
    def tara(o):
        if isinstance(o, dict):
            if "kod" in o and "net" in o:
                prog[o["kod"]] = {"ad": o.get("ad", ""), "m2": o["net"]}
            for v in o.values():
                tara(v)
        elif isinstance(o, list):
            for v in o:
                tara(v)
    tara(P)
    V["program"] = prog
ml = os.path.join(PD, "cikti", surum, "mekan_listesi.json")
if os.path.exists(ml):
    V["plan_alan"] = {m["kod"] + "|" + m["ad"]: round(m["alan"], 1)
                      for m in json.load(open(ml, encoding="utf-8"))["mekanlar"] if m.get("alan")}

html = open(os.path.join(PD, "etkilesimli_sablon.html"), encoding="utf-8").read()
html = html.replace("/*VERI*/null", json.dumps(V, ensure_ascii=False, separators=(",", ":")))
cik = os.path.join(PD, "cikti", surum, "etkilesimli_plan.html")
open(cik, "w", encoding="utf-8").write(html)
print(cik, len(html) // 1024, "KB", "bolme", len(bolmeler), "grup:",
      {g: sum(1 for b in bolmeler if b["g"] == g) for g in sorted(set(b["g"] for b in bolmeler))})
