"""Bir projenin etkilesimli plan sayfasini (tek HTML) uretir.

Kullanim: python3 tools/etkilesimli_plan/olustur.py <proje-adi> [surum]
Girdi : projeler/<proje>/model.json (+ kaynak yuz verisi, varsa kaynak/yollar_birlesik.json)
Cikti : projeler/<proje>/cikti/<surum>/etkilesimli_plan.html
Sayfada kullanici plan uzerinde kesit/gorunus hatti cizer; kesit ve 3B model tarayicida hesaplanir.
"Claude'a gonder" hatlari artifact veritabanina (hatlar/guncel) yazar; Claude bunu okuyup
model.json'daki "hatlar" listesine koyar ve uret.py ile olcekli paftalari uretir.
"""
import json
import math
import os
import sys

KOK = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
proje = sys.argv[1]
PD = os.path.join(KOK, "projeler", proje)
M = json.load(open(os.path.join(PD, "model.json"), encoding="utf-8"))
surum = sys.argv[2] if len(sys.argv) > 2 else M.get("surum", "v1")
V = json.load(open(os.path.join(PD, M["kaynak"]), encoding="utf-8"))
tas, cev = set(M["tasarim_katmanlari"]), set(M["cevre_katmanlari"])


def kod(m):
    if m in tas:
        return "t"
    if m in cev:
        return "c"
    return {"Yesil_Alan": "y", "Zemin": "z"}.get(m)


R = lambda p: [round(c / 10) * 10 for c in p]
yuzler = []
for f in V["yuzler"]:
    k = kod(f["m"])
    if k is None:
        continue
    if k == "z" and not all(abs(p[2]) < 1 for p in f["o"]):
        continue  # zeminden yalniz ust yuz
    yuzler.append({"m": k, "o": [R(p) for p in f["o"]], "i": [[R(p) for p in d] for d in f["i"]]})
yol_yolu = os.path.join(PD, "kaynak", "yollar_birlesik.json")
yollar = []
if os.path.exists(yol_yolu):
    Y = json.load(open(yol_yolu, encoding="utf-8"))
    yollar = [{"o": [R(p) for p in pg["o"]], "i": [[R(p) for p in d] for d in pg["i"]]} for pg in Y["poligonlar"]]

# tasarim merkezi ve baskin eksen acisi (dik aci yaslamasi icin)
tp = [p for f in yuzler if f["m"] == "t" for p in f["o"]]
merkez = [sum(p[0] for p in tp) / len(tp), sum(p[1] for p in tp) / len(tp)] if tp else [0, 0]
toplam = [0.0, 0.0]
for f in yuzler:
    if f["m"] not in ("t", "y"):
        continue
    o = f["o"]
    for a, b in zip(o, o[1:] + o[:1]):
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy)
        if L < 1000:
            continue
        t = math.atan2(dy, dx) * 4  # 90 derece periyot
        toplam[0] += L * math.cos(t)
        toplam[1] += L * math.sin(t)
eksen_aci = math.atan2(toplam[1], toplam[0]) / 4

# zemin kat ic yerlesimi (projede ic_model.py varsa): duvar poche, tefris, kapi-pencere, mekan adlari
zemin = None
if os.path.exists(os.path.join(PD, "ic_model.py")):
    import sys as _s
    _s.path.insert(0, PD)
    import ic_model
    from shapely.ops import unary_union
    IR = ic_model.kur()
    def halka(g):
        out = []
        for p in getattr(g, "geoms", [g]):
            if p.geom_type == "Polygon" and not p.is_empty:
                out.append({"o": [R(c) for c in p.exterior.coords[:-1]], "i": [[R(c) for c in r.coords[:-1]] for r in p.interiors]})
        return out
    duvar = unary_union([IR["plan_duvar"]] + [k["poly"] for k in IR["kolonlar"]])
    zemin = {"duvar": halka(duvar),
             "tefris": [h for mb in IR["mobilyalar"] for h in halka(mb["poly"].simplify(20))],
             "acik": [h for o in IR["aciklar"] for h in halka(o["rect"])],
             "merdiven": [h for m in IR["merdivenler"] for b in m["katlar"][0]["basamak"] for h in halka(b[0])],
             "mekan": [{"ad": mk["ad"], "alan": round(mk["alan"], 2), "p": R(mk["p"])} for mk in IR["mekanlar"]]}

veri = {"zemin": zemin, "proje": M["proje"], "surum": surum, "yuzler": yuzler, "yollar": yollar, "hatlar": M.get("hatlar", []),
        "merkez": merkez, "eksenAci": eksen_aci}
sablon = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "sablon.html"), encoding="utf-8").read()
js = json.dumps(veri, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
html = sablon.replace("/*VERI*/null", js).replace("{{PROJE}}", M["proje"].title())
cikti = os.path.join(PD, "cikti", surum)
os.makedirs(cikti, exist_ok=True)
yol = os.path.join(cikti, "etkilesimli_plan.html")
open(yol, "w", encoding="utf-8").write(html)
print(yol, f"{len(html) / 1024:.0f} KB", "eksen", round(math.degrees(eksen_aci), 2))
