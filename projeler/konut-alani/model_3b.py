"""konut-alani: ic_model prizmalarindan 3B model uretir.

Kullanim: python3 model_3b.py [surum]
Cikti (cikti/<surum>/):
  model_3b.3dm        Rhino modeli (mm, katmanli: Duvar, Doseme, Kolon, Merdiven, Cam, Kapi, Tefris, Cevre ...)
  model_3b_sahne.json Blender render betiginin girdisi (ucgenlenmis gruplar, agac noktalari)
Ayrica kesik (cutaway) surum: zemin kat +1.50'de kesilmis, kesit yuzleri "Kesik" grubunda.
"""
import json
import math
import os
import random
import sys

import rhino3dm
import shapely
from shapely.geometry import Point, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

import ic_model as I

SURUM = sys.argv[1] if len(sys.argv) > 1 else "v2"
CIKTI = os.path.join(I.KOK, "cikti", SURUM)
os.makedirs(CIKTI, exist_ok=True)
R = I.kur()
KESIM_Z = 1500

GRUP_AD = {"duvar": "Duvar", "doseme": "Doseme", "kolon": "Kolon", "merdiven": "Merdiven", "cam": "Cam",
           "kapi": "Kapi", "mobilya": "Tefris"}


class Mesh:
    def __init__(self):
        self.v, self.f = [], []

    def ekle(self, pts, tri):
        b = len(self.v)
        self.v += pts
        self.f += [tuple(b + i for i in t) for t in tri]


def ucgenle(poly):
    """Delikli poligonu ucgenler: [(p0,p1,p2), ...] (2B, ccw)."""
    out = []
    tris = shapely.constrained_delaunay_triangles(poly)
    for t in getattr(tris, "geoms", [tris]):
        if t.is_empty or t.area < 1:
            continue
        c = list(orient(t).exterior.coords)[:3]
        out.append(c)
    return out


def prizma(m, poly, z0, z1, kesik=None):
    """Poligonu z0..z1 arasinda kat. kesik: ust yuz ayri meshe (kesim yuzu)."""
    poly = orient(poly.buffer(0))
    for p in getattr(poly, "geoms", [poly]):
        if p.area < 100:
            continue
        p = orient(p)
        ust = m if kesik is None else kesik
        for a, b, c in ucgenle(p):
            ust.ekle([(a[0], a[1], z1), (b[0], b[1], z1), (c[0], c[1], z1)], [(0, 1, 2)])
            m.ekle([(a[0], a[1], z0), (c[0], c[1], z0), (b[0], b[1], z0)], [(0, 1, 2)])
        for halka in [p.exterior] + list(p.interiors):
            cs = list(halka.coords)
            for a, b in zip(cs, cs[1:]):
                m.ekle([(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)], [(0, 1, 2), (0, 2, 3)])


def yuz_ucgenle(m, o, ic=()):
    """SketchUp'tan gelen duzlemsel 3B yuzu ucgenler."""
    import numpy as np
    P = np.array(o, float)
    n = np.cross(P[1] - P[0], P[2] - P[0])
    for i in range(2, len(P)):
        n2 = np.cross(P[1] - P[0], P[i] - P[0])
        if np.linalg.norm(n2) > np.linalg.norm(n):
            n = n2
    if np.linalg.norm(n) < 1e-6:
        return
    n = n / np.linalg.norm(n)
    a = np.array([1, 0, 0]) if abs(n[0]) < 0.9 else np.array([0, 1, 0])
    e1 = np.cross(n, a)
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(n, e1)
    d = lambda q: [(float(np.dot(x - P[0], e1)), float(np.dot(x - P[0], e2))) for x in np.array(q, float)]
    try:
        pg = Polygon(d(o), [d(h) for h in ic]).buffer(0)
    except Exception:
        return
    for tri in ucgenle(pg) if not pg.is_empty else []:
        pts = [tuple((P[0] + u * e1 + v * e2).tolist()) for u, v in tri]
        m.ekle(pts, [(0, 1, 2)])


def kur(kesim=None):
    gruplar = {}
    kesik = Mesh()
    for pr in R["prizmalar"]:
        z0, z1 = pr["z0"], pr["z1"]
        if kesim is not None:
            if z0 >= kesim:
                continue
            kesilen = z1 > kesim
            z1 = min(z1, kesim)
        else:
            kesilen = False
        g = gruplar.setdefault(GRUP_AD[pr["k"]], Mesh())
        prizma(g, pr["poly"], z0, z1, kesik if kesilen and pr["k"] in ("duvar", "kolon", "merdiven") else None)
    if kesim is not None:
        gruplar["Kesik"] = kesik
    return gruplar


def cevre():
    """SketchUp cevre yapilari, yesil alan, zemin ve yollar."""
    gr = {"Cevre_Bina": Mesh(), "Yesil": Mesh(), "Zemin": Mesh(), "Yol": Mesh()}
    for f in I.V["yuzler"]:
        if f["m"] in I.TAS:
            continue
        hedef = {"Binalar": "Cevre_Bina", "Yesil_Alan": "Yesil", "Zemin": "Zemin"}.get(f["m"] or "Binalar")
        if hedef is None:
            continue
        if hedef == "Zemin" and not all(abs(p[2]) < 1 for p in f["o"]):
            continue
        yuz_ucgenle(gr[hedef], f["o"], f.get("i", []))
    Y = json.load(open(os.path.join(I.KOK, "kaynak", "yollar_birlesik.json"), encoding="utf-8"))
    for pg in Y["poligonlar"]:
        p = Polygon(pg["o"], pg["i"]).buffer(0)
        for a, b, c in ucgenle(p):
            gr["Yol"].ekle([(x, y, Y["z"] + 5) for x, y in (a, b, c)], [(0, 1, 2)])
    return gr


def agaclar():
    rnd = random.Random(11)
    yesil = unary_union([Polygon([p[:2] for p in f["o"]]) for f in I.V["yuzler"]
                         if f["m"] == "Yesil_Alan" and len(f["o"]) >= 3]).buffer(0)
    yasak = unary_union([b["iz"] for b in R["binalar"]]).buffer(3800)
    nok = []
    deneme = 0
    while len(nok) < 12 and deneme < 4000:
        deneme += 1
        x0, y0, x1, y1 = yesil.bounds
        p = Point(rnd.uniform(x0, x1), rnd.uniform(y0, y1))
        if not yesil.buffer(-1200).contains(p) or yasak.contains(p):
            continue
        if any(p.distance(q) < 6500 for q in nok):
            continue
        nok.append(p)
    return [{"x": p.x, "y": p.y, "h": 5500 + rnd.random() * 2000} for p in nok]


def dm_yaz(gruplar, yol):
    m3 = rhino3dm.File3dm()
    m3.Settings.ModelUnitSystem = rhino3dm.UnitSystem.Millimeters
    renk = {"Duvar": (235, 233, 228), "Doseme": (200, 200, 200), "Kolon": (120, 120, 120), "Merdiven": (170, 170, 170),
            "Cam": (140, 180, 200), "Kapi": (160, 120, 80), "Tefris": (190, 160, 120), "Kesik": (20, 20, 20),
            "Cevre_Bina": (210, 210, 210), "Yesil": (150, 180, 130), "Zemin": (230, 230, 225), "Yol": (170, 170, 170)}
    for ad, m in gruplar.items():
        if not m.f:
            continue
        L = rhino3dm.Layer()
        L.Name = ad
        L.Color = (*renk.get(ad, (200, 200, 200)), 255)
        li = m3.Layers.Add(L)
        mesh = rhino3dm.Mesh()
        for v in m.v:
            mesh.Vertices.Add(*v)
        for f in m.f:
            mesh.Faces.AddFace(*f)
        mesh.Normals.ComputeNormals()
        mesh.Compact()
        at = rhino3dm.ObjectAttributes()
        at.LayerIndex = li
        at.Name = ad
        m3.Objects.AddMesh(mesh, at)
    m3.Write(yol, 7)


def glb_yaz(gruplar, yol, renk):
    """Bagimsiz GLB yazici: grup basina bir mesh ve malzeme (metre, Y yukari)."""
    import struct
    import numpy as np
    ikili, gorunum, erisim, meshler, malz, dugum = b"", [], [], [], [], []
    for ad, m in gruplar.items():
        if not m.f:
            continue
        V = np.array(m.v, dtype=np.float32) / 1000.0
        V = np.stack([V[:, 0], V[:, 2], -V[:, 1]], axis=1).astype(np.float32)
        F = np.array(m.f, dtype=np.uint32).ravel()
        for veri, hedef in ((V.tobytes(), 34962), (F.tobytes(), 34963)):
            while len(ikili) % 4:
                ikili += b"\0"
            gorunum.append({"buffer": 0, "byteOffset": len(ikili), "byteLength": len(veri), "target": hedef})
            ikili += veri
        erisim.append({"bufferView": len(gorunum) - 2, "componentType": 5126, "count": len(V), "type": "VEC3",
                       "min": V.min(0).tolist(), "max": V.max(0).tolist()})
        erisim.append({"bufferView": len(gorunum) - 1, "componentType": 5125, "count": len(F), "type": "SCALAR"})
        c = [x / 255 for x in renk.get(ad, (200, 200, 200))]
        malz.append({"name": ad, "doubleSided": True, "pbrMetallicRoughness": {
            "baseColorFactor": c + [0.55 if ad == "Cam" else 1.0], "metallicFactor": 0, "roughnessFactor": 0.85},
            **({"alphaMode": "BLEND"} if ad == "Cam" else {})})
        meshler.append({"name": ad, "primitives": [{"attributes": {"POSITION": len(erisim) - 2},
                                                    "indices": len(erisim) - 1, "material": len(malz) - 1}]})
        dugum.append({"mesh": len(meshler) - 1, "name": ad})
    while len(ikili) % 4:
        ikili += b"\0"
    js = json.dumps({"asset": {"version": "2.0", "generator": "archtools model_3b"}, "scene": 0,
                     "scenes": [{"nodes": list(range(len(dugum)))}], "nodes": dugum, "meshes": meshler,
                     "materials": malz, "accessors": erisim, "bufferViews": gorunum,
                     "buffers": [{"byteLength": len(ikili)}]}).encode()
    while len(js) % 4:
        js += b" "
    with open(yol, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(ikili)))
        fh.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
        fh.write(struct.pack("<II", len(ikili), 0x004E4942) + ikili)


RENK = {"Duvar": (235, 233, 228), "Doseme": (200, 200, 200), "Kolon": (120, 120, 120), "Merdiven": (170, 170, 170),
        "Cam": (140, 180, 200), "Kapi": (160, 120, 80), "Tefris": (190, 160, 120), "Kesik": (20, 20, 20),
        "Cevre_Bina": (210, 210, 210), "Yesil": (150, 180, 130), "Zemin": (230, 230, 225), "Yol": (170, 170, 170)}


def main():
    tam = kur()
    kesikli = kur(KESIM_Z)
    cv = cevre()
    dm_yaz({**tam, **cv}, os.path.join(CIKTI, "model_3b.3dm"))
    glb_yaz({**tam, **cv}, os.path.join(CIKTI, "model_3b.glb"), RENK)
    sahne = {"tam": {k: {"v": m.v, "f": m.f} for k, m in tam.items()},
             "kesik": {k: {"v": m.v, "f": m.f} for k, m in kesikli.items()},
             "cevre": {k: {"v": m.v, "f": m.f} for k, m in cv.items()},
             "agac": agaclar(),
             "merkez": [-1000, 0]}
    json.dump(sahne, open(os.path.join(CIKTI, "model_3b_sahne.json"), "w"), separators=(",", ":"))
    print("tamam", {k: len(m.f) for k, m in tam.items()}, "agac", len(sahne["agac"]))


if __name__ == "__main__":
    main()
