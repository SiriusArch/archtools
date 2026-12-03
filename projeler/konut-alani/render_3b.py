"""model_3b_sahne.json'dan Blender (Cycles CPU + Freestyle) render.

Kullanim:
  blender -b --factory-startup --python render_3b.py -- <sahne.json> <cikti.png> <kamera> [ornek]
  (.glb artik model_3b.py ile yaziliyor; Blender gltf disa aktarimi numpy istedigi icin kullanilmiyor)
kamera: kus | akso_kesik | goz | glb (yalniz .glb disa aktarir, cikti yolu .glb)
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
SAHNE, CIKTI, KAMERA = argv[0], argv[1], argv[2]
ORNEK = int(argv[3]) if len(argv) > 3 else 64
S = json.load(open(SAHNE))
mm = 0.001

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

RENK = {  # (renk, puruzluluk, metal)
    "Duvar": ((0.93, 0.92, 0.89), 0.85, 0),
    "Doseme": ((0.86, 0.85, 0.83), 0.9, 0),
    "Kolon": ((0.80, 0.80, 0.78), 0.9, 0),
    "Merdiven": ((0.82, 0.82, 0.80), 0.9, 0),
    "Cam": ((0.28, 0.34, 0.38), 0.06, 0.3),
    "Kapi": ((0.62, 0.48, 0.34), 0.6, 0),
    "Tefris": ((0.80, 0.68, 0.52), 0.7, 0),
    "Kesik": ((0.03, 0.03, 0.03), 0.9, 0),
    "Cevre_Bina": ((0.90, 0.90, 0.90), 0.9, 0),
    "Yesil": ((0.66, 0.72, 0.60), 0.95, 0),
    "Zemin": ((0.88, 0.88, 0.86), 0.95, 0),
    "Yol": ((0.74, 0.74, 0.73), 0.95, 0),
    "Agac": ((0.92, 0.92, 0.90), 0.9, 0),
    "Govde": ((0.55, 0.52, 0.48), 0.9, 0),
}
if KAMERA == "akso_kesik":  # kesik aksonometride cevre sade beyaz
    RENK["Cevre_Bina"] = ((0.97, 0.97, 0.97), 0.9, 0)
    RENK["Yesil"] = ((0.80, 0.84, 0.76), 0.95, 0)


def malzeme(ad):
    if ad in bpy.data.materials:
        return bpy.data.materials[ad]
    m = bpy.data.materials.new(ad)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    c, r, met = RENK.get(ad, ((0.9, 0.9, 0.9), 0.9, 0))
    b.inputs["Base Color"].default_value = (*c, 1)
    b.inputs["Roughness"].default_value = r
    b.inputs["Metallic"].default_value = met
    m.diffuse_color = (*c, 1)
    return m


def nesne(ad, veri, gizli_cizgi=False):
    if not veri["f"]:
        return None
    me = bpy.data.meshes.new(ad)
    me.from_pydata([(x * mm, y * mm, z * mm) for x, y, z in veri["v"]], [], veri["f"])
    me.validate()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(ad, me)
    sc.collection.objects.link(o)
    me.materials.append(malzeme(ad))
    return o


gruplar = S["kesik"] if KAMERA == "akso_kesik" else S["tam"]
for ad, v in gruplar.items():
    nesne(ad, v)
for ad, v in S["cevre"].items():
    if KAMERA == "akso_kesik" and ad in ("Zemin", "Cevre_Bina"):
        continue
    nesne(ad, v)

# agaclar: maket agaci (govde + yuvarlak tac)
for i, a in enumerate(S["agac"] if KAMERA != "akso_kesik" else []):
    x, y, h = a["x"] * mm, a["y"] * mm, a["h"] * mm
    r = h * 0.24
    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.12, depth=h * 0.6, location=(x, y, h * 0.3))
    g = bpy.context.object
    g.data.materials.append(malzeme("Govde"))
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=r, location=(x, y, h - r))
    t = bpy.context.object
    t.scale = (1, 1, 0.92)
    t.data.materials.append(malzeme("Agac"))

if KAMERA == "akso_kesik":  # alt kisimlari gizleyen beyaz zemin
    bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, -0.16))
    bpy.context.object.data.materials.append(malzeme("Zemin"))

if KAMERA == "glb":
    bpy.ops.export_scene.gltf(filepath=CIKTI, export_format="GLB", export_apply=True)
    print("KAYDEDILDI", CIKTI)
    sys.exit(0)

# ---------------- kamera
mx, my = S["merkez"][0] * mm, S["merkez"][1] * mm
kd = bpy.data.cameras.new("Kamera")
kd.clip_end = 3000
kam = bpy.data.objects.new("Kamera", kd)
sc.collection.objects.link(kam)
if KAMERA == "kus":
    hedef = Vector((mx, my, 3.0))
    kam.location = hedef + Vector((38, -52, 58))
    kd.lens = 42
elif KAMERA == "akso_kesik":
    hedef = Vector((mx, my - 1.0, 0.5))
    kam.location = hedef + Vector((1, -1, 1.25)).normalized() * 300
    kd.type = "ORTHO"
    kd.ortho_scale = 44
elif KAMERA == "goz":
    hedef = Vector((0.8, 4.0, 4.2))
    kam.location = Vector((-1.2, -21.0, 1.65))
    kd.lens = 22
kam.rotation_euler = (hedef - kam.location).to_track_quat("-Z", "Y").to_euler()
sc.camera = kam

# ---------------- isik ve render
sc.render.engine = "CYCLES"
sc.cycles.device = "CPU"
sc.cycles.samples = ORNEK
sc.cycles.use_denoising = False
sc.cycles.max_bounces = 4
dunya = bpy.data.worlds.new("Dunya")
dunya.use_nodes = True
bg = dunya.node_tree.nodes["Background"]
bg.inputs[0].default_value = (1, 1, 1, 1)
bg.inputs[1].default_value = 0.75
sc.world = dunya
gunes = bpy.data.lights.new("Gunes", "SUN")
gunes.energy = 3.0
gunes.angle = math.radians(2.5)
gn = bpy.data.objects.new("Gunes", gunes)
sc.collection.objects.link(gn)
gn.rotation_euler = (math.radians(42), 0, math.radians(32))
sc.render.use_freestyle = True
sc.render.line_thickness_mode = "ABSOLUTE"
sc.render.line_thickness = 0.9 if KAMERA != "goz" else 0.7
fs = sc.view_layers[0].freestyle_settings
ls = fs.linesets.new("Kenar")
ls.select_by_visibility = True
ls.select_crease = True
ls.select_border = True
ls.select_silhouette = True
fs.crease_angle = math.radians(140)
cizgi = bpy.data.linestyles.new("Cizgi")
cizgi.color = (0.08, 0.08, 0.08)
for l in fs.linesets:
    l.linestyle = cizgi
sc.view_settings.view_transform = "Standard"
sc.view_settings.look = "None"
sc.render.resolution_x = 2400
sc.render.resolution_y = 1600
sc.render.film_transparent = True
sc.render.filepath = CIKTI
os.makedirs(os.path.dirname(CIKTI), exist_ok=True)
bpy.ops.render.render(write_still=True)
if True:  # saydam arka plani beyaza bas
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
