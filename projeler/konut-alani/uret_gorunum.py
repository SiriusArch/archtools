"""SketchUp yuz verisinden (kaynak/sketchup_yuzler.json) Blender'da kutle gorunumu uretir.

Calistirma:
  blender -b --factory-startup --python projeler/konut-alani/uret_gorunum.py -- <cikti.png> [kamera]
kamera: kus (varsayilan, guneydoğudan kusbakisi) | ust (tepeden) | goz (yaya seviyesi)
"""
import json
import math
import os
import sys

import bpy
from mathutils import Vector

KOK = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
CIKTI = argv[0] if argv else os.path.join(KOK, "cikti", "v1", "kutle_kus.png")
KAMERA = argv[1] if len(argv) > 1 else "kus"

RENKLER = {  # (R, G, B) 0-1
    "Zemin": (0.86, 0.86, 0.84),
    "Yesil_Alan": (0.62, 0.74, 0.52),
    "Yollar": (0.72, 0.72, 0.72),
    "Binalar": (0.96, 0.96, 0.95),
    "Tasarim_Binalar": (0.85, 0.55, 0.38),
    "Tasarim_Binalar_2": (0.92, 0.70, 0.50),
}

if KAMERA == "akso":  # siyah beyaz: tasarim acik gri, gerisi beyaz
    RENKLER = {k: (1.0, 1.0, 1.0) for k in RENKLER}
    RENKLER["Tasarim_Binalar"] = RENKLER["Tasarim_Binalar_2"] = (0.22, 0.22, 0.22)
    RENKLER["Yollar"] = (0.7, 0.7, 0.7)

veri = json.load(open(os.path.join(KOK, "kaynak", "sketchup_yuzler.json"), encoding="utf-8"))

bpy.ops.wm.read_factory_settings(use_empty=True)
sahne = bpy.context.scene

gruplar = {}
for f in veri["yuzler"]:
    gruplar.setdefault(f["m"] or "Binalar", []).append(f)

import bmesh
yb = json.load(open(os.path.join(KOK, "kaynak", "yollar_birlesik.json"), encoding="utf-8"))
gruplar.pop("Yollar", None)

def yol_nesnesi():
    bm = bmesh.new()
    z = yb["z"] / 1000.0 + 0.005
    for pg in yb["poligonlar"]:
        for halka in [pg["o"]] + pg["i"]:
            vs = [bm.verts.new((x / 1000.0, y / 1000.0, z)) for x, y in halka]
            for a in range(len(vs)):
                bm.edges.new((vs[a], vs[(a + 1) % len(vs)]))
    bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=True, edges=bm.edges[:])
    mesh = bpy.data.meshes.new("Yollar")
    bm.to_mesh(mesh); bm.free()
    nesne = bpy.data.objects.new("Yollar", mesh)
    sahne.collection.objects.link(nesne)
    mat = bpy.data.materials.new("Yollar")
    mat.diffuse_color = (*RENKLER["Yollar"], 1.0)
    mesh.materials.append(mat)

yol_nesnesi()
for ad, yuzler in gruplar.items():
    verts, polys = [], []
    for f in yuzler:
        idx = []
        for x, y, z in f["o"]:
            idx.append(len(verts))
            verts.append((x / 1000.0, y / 1000.0, z / 1000.0))
        polys.append(idx)
    mesh = bpy.data.meshes.new(ad)
    mesh.from_pydata(verts, [], polys)
    mesh.validate()
    nesne = bpy.data.objects.new(ad, mesh)
    sahne.collection.objects.link(nesne)
    mat = bpy.data.materials.new(ad)
    r, g, b = RENKLER.get(ad, (0.9, 0.9, 0.9))
    mat.diffuse_color = (r, g, b, 1.0)
    mesh.materials.append(mat)

# kamera: tasarim binalarinin merkezine bakar
hedef = Vector((-1.0, 0.0, 4.0))
konumlar = {
    "kus": Vector((70.0, -85.0, 60.0)),
    "ust": Vector((0.0, 0.0, 220.0)),
    "goz": Vector((35.0, -48.0, 1.7)),
    "akso": Vector((-1.0, 0.0, 4.0)) + Vector((1, -1, 1.15)).normalized() * 300,
}
kam_veri = bpy.data.cameras.new("Kamera")
kam_veri.lens = {"kus": 40, "ust": 50, "goz": 24}.get(KAMERA, 40)
kam_veri.clip_end = 2000
if KAMERA == "ust":
    kam_veri.type = "ORTHO"
    kam_veri.ortho_scale = 175
if KAMERA == "akso":
    kam_veri.type = "ORTHO"
    kam_veri.ortho_scale = 100
kam = bpy.data.objects.new("Kamera", kam_veri)
sahne.collection.objects.link(kam)
kam.location = konumlar.get(KAMERA, konumlar["kus"])
yon = hedef - kam.location
kam.rotation_euler = yon.to_track_quat("-Z", "Y").to_euler()
if KAMERA == "ust":
    kam.rotation_euler = (0, 0, 0)
sahne.camera = kam

# Cycles CPU (Workbench/EEVEE ekran ister): beyaz gok, gunes, Freestyle kenar cizgisi
sahne.render.engine = "CYCLES"
sahne.cycles.device = "CPU"
sahne.cycles.samples = 48
sahne.cycles.use_denoising = False
dunya = bpy.data.worlds.new("Dunya"); dunya.use_nodes = True
dunya.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
dunya.node_tree.nodes["Background"].inputs[1].default_value = 0.6
sahne.world = dunya
gunes = bpy.data.lights.new("Gunes", "SUN"); gunes.energy = 3.2; gunes.angle = 0.05
gn = bpy.data.objects.new("Gunes", gunes); sahne.collection.objects.link(gn)
gn.rotation_euler = (math.radians(40), math.radians(0), math.radians(35))
for m in bpy.data.materials:
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = m.diffuse_color
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
sahne.render.use_freestyle = True
sahne.render.line_thickness = 1.1 if KAMERA == "akso" else 0.8
ls = sahne.view_layers[0].freestyle_settings.linesets.new("Kenar")
ls.select_by_visibility = True; ls.select_crease = False
cizgi = bpy.data.linestyles.new("Cizgi"); cizgi.color = (0, 0, 0) if KAMERA == "akso" else (0.12, 0.12, 0.12)
for l in sahne.view_layers[0].freestyle_settings.linesets:
    l.linestyle = cizgi
sahne.view_settings.view_transform = "Standard"
sahne.render.resolution_x = 1920
sahne.render.resolution_y = 1280
sahne.render.film_transparent = KAMERA == "akso"
sahne.render.filepath = CIKTI
os.makedirs(os.path.dirname(CIKTI), exist_ok=True)
bpy.ops.render.render(write_still=True)
if KAMERA == "akso":  # saydam arka plani beyaza bas
    img = bpy.data.images.load(CIKTI)
    px = list(img.pixels)
    for q in range(0, len(px), 4):
        a = px[q + 3]
        for c in range(3):
            px[q + c] = px[q + c] * a + (1 - a)
        px[q + 3] = 1.0
    img.pixels = px
    img.save()
print("KAYDEDILDI", CIKTI)
