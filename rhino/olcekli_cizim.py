#! python3
# -*- coding: utf-8 -*-
"""
Olcekli Cizim Ureticisi - Rhino 8 (Windows / Mac)

Secilen 3B modelden su cizimleri uretir:
  * PLAN      : verilen kotlarda yatay kesit (kesilen elemanlar kalin + siyah tarama)
  * KESIT     : iki noktayla tanimlanan dusey kesit (A-A, B-B ...)
  * GORUNUS   : Guney / Kuzey / Dogu / Bati cepheleri
  * ISARETLER : olcu zincirleri (cm), aks cizgileri + balonlar (1,2,3 / A,B,C),
                kot isaretleri (doseme ustleri otomatik bulunur), planlarda
                kesit hatlari ve kat kotu
Her cizim modelin saginda 1:1 boyutta 2B cizgi olarak olusturulur ve
her biri icin olcekli bir A3 Layout (pafta) acilir (1/50 varsayilan; cizim
sigmazsa otomatik olarak 1/100, 1/200 ... secilir).

Calistirma:
  Rhino komut satiri ->  RunPythonScript  -> bu dosyayi sec
  (ya da ScriptEditor ile acip Calistir)

Notlar:
  * Brep, Extrusion (duvar/doseme), SubD, Mesh ve blok nesneleri desteklenir.
  * Kalem kalinliklari katmanlarin "Print Width" degerine yazilir; Layout'ta
    gormek icin Rhino'da "Print Display" (PrintDisplay) acin.
  * Tek komutla geri alinabilir: Undo.
"""

import System
import Rhino
import Rhino.Geometry as rg
import Rhino.DocObjects as rd
import rhinoscriptsyntax as rs
import scriptcontext as sc

# ----------------------------------------------------------------- ayarlar --
KATMAN_KOK = "OLCEKLI_CIZIM"
SON_RAPOR = [""]          # calistir() sonunda mesaj kutusunda gosterilir
OLCEKLER = [20, 50, 100, 200, 500, 1000]
PAFTA_W, PAFTA_H = 420.0, 297.0          # A3 yatay, mm
PAFTA_KENAR = 10.0                       # mm
BASLIK_YUKSEKLIK = 22.0                  # mm (alt bant)

# ad: (kalem kalinligi mm, renk RGB, cizgi tipi)
KALEMLER = {
    "Kesilen":     (0.50, (0, 0, 0), None),
    "Gorunen":     (0.18, (70, 70, 70), None),
    "Tarama":      (0.00, (30, 30, 30), None),
    "Yazi":        (0.18, (0, 0, 0), None),
    "Olcu":        (0.13, (0, 0, 0), None),
    "Aks":         (0.13, (180, 0, 0), "Center"),
    "Kot":         (0.18, (0, 0, 0), None),
    "Kesit hatti": (0.35, (0, 0, 0), "DashDot"),
}

doc = sc.doc
TOL = doc.ModelAbsoluteTolerance
SILUET_YOK = getattr(rg.SilhouetteType, "None")   # "None" Python'da anahtar kelime


# ---------------------------------------------------------------- yardimci --
def mm_to_model(mm):
    return mm * Rhino.RhinoMath.UnitScale(Rhino.UnitSystem.Millimeters, doc.ModelUnitSystem)


def m_to_model(m):
    return m * Rhino.RhinoMath.UnitScale(Rhino.UnitSystem.Meters, doc.ModelUnitSystem)


def cizgi_tipi(ad):
    if not ad:
        return -1
    for isim in (ad, "Center", "Dashed"):
        try:
            lt = doc.Linetypes.FindName(isim)
            if lt is not None:
                return lt.Index
        except Exception:
            pass
        try:
            i = doc.Linetypes.Find(isim)
            if i >= 0:
                return i
        except Exception:
            pass
    return -1


def katman(yol, renk=(0, 0, 0), kalinlik=0.0, tip=None):
    """'A::B::C' yolundaki katmani (yoksa olusturarak) dondurur."""
    idx = doc.Layers.FindByFullPath(yol, -1)
    if idx >= 0:
        return idx
    parcalar = yol.split("::")
    ust_id = System.Guid.Empty
    tam = ""
    for i, ad in enumerate(parcalar):
        tam = ad if i == 0 else tam + "::" + ad
        idx = doc.Layers.FindByFullPath(tam, -1)
        if idx < 0:
            L = rd.Layer()
            L.Name = ad
            if ust_id != System.Guid.Empty:
                L.ParentLayerId = ust_id
            if i == len(parcalar) - 1:
                L.Color = System.Drawing.Color.FromArgb(renk[0], renk[1], renk[2])
                L.PlotWeight = kalinlik
                lt = cizgi_tipi(tip)
                if lt >= 0:
                    L.LinetypeIndex = lt
            idx = doc.Layers.Add(L)
        ust_id = doc.Layers[idx].Id
    return idx


def cizim_katmanlari(cizim_adi):
    out = {}
    for ad, (kalinlik, renk, tip) in KALEMLER.items():
        out[ad] = katman(KATMAN_KOK + "::" + cizim_adi + "::" + ad, renk, kalinlik, tip)
    return out


def nitelik(layer_idx):
    a = rd.ObjectAttributes()
    a.LayerIndex = layer_idx
    return a


def geometri_to_brep(g, uyarilar):
    if isinstance(g, rg.Brep):
        return g.DuplicateBrep()
    if isinstance(g, rg.Extrusion):
        return g.ToBrep(True)
    if isinstance(g, rg.SubD):
        try:
            return g.ToBrep(rg.SubDToBrepOptions.Default)
        except Exception:
            return rg.Brep.CreateFromSubD(g) if hasattr(rg.Brep, "CreateFromSubD") else None
    if isinstance(g, rg.Mesh):
        if g.Faces.Count > 20000:
            uyarilar.append("Cok buyuk mesh atlandi ({} yuz).".format(g.Faces.Count))
            return None
        return rg.Brep.CreateFromMesh(g, True)
    return None


def breplere_cevir(ids, uyarilar):
    breps = []

    def isle(obj):
        if isinstance(obj, rd.InstanceObject):
            try:
                for alt in obj.GetSubObjects():
                    isle(alt)
            except Exception:
                uyarilar.append("Bir blok acilamadi.")
            return
        b = geometri_to_brep(obj.Geometry, uyarilar)
        if b is not None and b.IsValid:
            breps.append(b)

    for oid in ids:
        obj = doc.Objects.FindId(oid)
        if obj is not None:
            isle(obj)
    return breps


def kutu(geos):
    bb = rg.BoundingBox.Empty
    for g in geos:
        bb.Union(g.GetBoundingBox(True))
    return bb


# ----------------------------------------------------------------- kesme ----
def kes(breps, duzlem):
    """Duzlem normalinin gosterdigi taraf atilir, ters taraf (kapatilarak) kalir."""
    kalan = []
    for b in breps:
        uz = [duzlem.DistanceTo(c) for c in b.GetBoundingBox(True).GetCorners()]
        if max(uz) <= TOL:
            kalan.append(b)
            continue
        if min(uz) >= -TOL:
            continue

        def uygun(parcalar):
            return [p for p in (parcalar or [])
                    if duzlem.DistanceTo(p.GetBoundingBox(True).Center) <= TOL]

        parcalar = uygun(b.Trim(duzlem, TOL))
        if not parcalar:                          # Trim yonu ters yorumlandiysa
            ters = rg.Plane(duzlem)
            ters.Flip()
            parcalar = uygun(b.Trim(ters, TOL))
        if not parcalar:                          # duzlemi gercekte kesmiyor
            nokta = b.ClosestPoint(b.GetBoundingBox(True).Center)
            if duzlem.DistanceTo(nokta) <= TOL:
                kalan.append(b)
            continue
        for p in parcalar:
            kapali = p.CapPlanarHoles(TOL)
            kalan.append(kapali if kapali is not None else p)
    return kalan


def kesit_egrileri(breps, duzlem):
    egriler = []
    for b in breps:
        try:
            sonuc = rg.Intersect.Intersection.BrepPlane(b, duzlem, TOL)
        except Exception:
            continue
        if sonuc and sonuc[0] and sonuc[1]:
            egriler.extend(sonuc[1])
    if egriler:
        egriler = list(rg.Curve.JoinCurves(egriler, TOL * 2.0))
    return egriler


# ------------------------------------------------------ gizli cizgi (Make2D) --
def make2d(breps, yon, yukari):
    bb = kutu(breps)
    c = bb.Center
    r = max(bb.Diagonal.Length, 1.0)
    yon = rg.Vector3d(yon)
    yon.Unitize()

    vi = rd.ViewportInfo()
    vi.ChangeToParallelProjection(True)
    vi.SetCameraLocation(c - yon * (2.0 * r))
    vi.SetCameraDirection(yon)
    vi.SetCameraUp(yukari)
    vi.SetFrustum(-r, r, -r, r, 0.5 * r, 4.0 * r)
    try:
        vi.ScreenPort = System.Drawing.Rectangle(0, 0, 1000, 1000)
    except Exception:
        pass

    prm = rg.HiddenLineDrawingParameters()
    prm.AbsoluteTolerance = TOL
    prm.IncludeTangentEdges = False
    prm.IncludeHiddenCurves = False
    prm.Flatten = True
    prm.SetViewport(vi)
    for b in breps:
        prm.AddGeometry(b, None)

    hld = rg.HiddenLineDrawing.Compute(prm, True)
    if hld is None:
        return None, []

    duzle = rg.Transform.PlanarProjection(rg.Plane.WorldXY)
    gorunen = []
    for seg in hld.Segments:
        if seg is None or seg.ParentCurve is None:
            continue
        if seg.ParentCurve.SilhouetteType == SILUET_YOK:
            continue
        if seg.SegmentVisibility != rg.HiddenLineDrawingSegment.Visibility.Visible:
            continue
        crv = seg.CurveGeometry
        if crv is None:
            continue
        crv = crv.DuplicateCurve()
        crv.Transform(duzle)
        gorunen.append(crv)
    return hld, gorunen


def kesitleri_sayfaya(hld, kesitler):
    """Dunya koordinatindaki kesit egrilerini Make2D cizim duzlemine tasir."""
    duzle = rg.Transform.PlanarProjection(rg.Plane.WorldXY)
    out = []
    for c in kesitler:
        k = c.DuplicateCurve()
        k.Transform(hld.WorldToHiddenLine)
        k.Transform(duzle)
        out.append(k)
    return out


def tekrari_ayikla(gorunen, kesilen):
    """Kesilen kenarlarla cakisan ince cizgileri at (kalin cizginin altinda kalmasin)."""
    if not kesilen:
        return gorunen
    esik = TOL * 5.0
    out = []
    for g in gorunen:
        noktalar = [g.PointAtStart, g.PointAtEnd, g.PointAtNormalizedLength(0.5)]
        ust_uste = True
        for p in noktalar:
            yakin = False
            for k in kesilen:
                ok, t = k.ClosestPoint(p, esik)
                if ok:
                    yakin = True
                    break
            if not yakin:
                ust_uste = False
                break
        if not ust_uste:
            out.append(g)
    return out


def solid_tarama_indeksi():
    try:
        hp = doc.HatchPatterns.FindName("Solid")
        if hp is not None:
            return hp.Index
    except Exception:
        pass
    try:
        return doc.HatchPatterns.Find("Solid", True)
    except Exception:
        return -1


# ---------------------------------------------------------------- yazilar ---
def yazi_nesnesi(metin, nokta, yukseklik, ortala=False):
    try:
        te = rg.TextEntity.Create(metin, rg.Plane(nokta, rg.Vector3d.ZAxis),
                                  doc.DimStyles.Current, False, 0, 0)
        te.TextHeight = yukseklik
    except Exception:
        return None
    if ortala:
        try:
            te.Justification = rd.TextJustification.MiddleCenter
        except Exception:
            pass
    return te


def sayfaya_ekle(sayfa, geo, layer_idx):
    a = nitelik(layer_idx)
    a.Space = rd.ActiveSpace.PageSpace
    a.ViewportId = sayfa.MainViewport.Id
    if isinstance(geo, rg.TextEntity):
        return doc.Objects.AddText(geo, a)
    return doc.Objects.Add(geo, a)


# ------------------------------------------------------------------ pafta ---
def pafta_olustur(ad, bb, olcek_istenen, kat):
    sayfa_carpan = Rhino.RhinoMath.UnitScale(Rhino.UnitSystem.Millimeters, doc.PageUnitSystem)
    model_mm = Rhino.RhinoMath.UnitScale(doc.ModelUnitSystem, Rhino.UnitSystem.Millimeters)

    dw = PAFTA_W - 2 * PAFTA_KENAR
    dh = PAFTA_H - 2 * PAFTA_KENAR - BASLIK_YUKSEKLIK
    gw = (bb.Max.X - bb.Min.X) * model_mm
    gh = (bb.Max.Y - bb.Min.Y) * model_mm

    olcek = OLCEKLER[-1]
    for s in OLCEKLER:
        if s >= olcek_istenen and gw / s <= dw * 0.92 and gh / s <= dh * 0.92:
            olcek = s
            break

    W, H, K = PAFTA_W * sayfa_carpan, PAFTA_H * sayfa_carpan, PAFTA_KENAR * sayfa_carpan
    B = BASLIK_YUKSEKLIK * sayfa_carpan
    sayfa = doc.Views.AddPageView("{} - 1-{}".format(ad, olcek), W, H)
    if sayfa is None:
        return None, olcek

    detay = sayfa.AddDetailView(ad, rg.Point2d(K, K + B), rg.Point2d(W - K, H - K),
                                rd.DefinedViewportProjection.Top)
    if detay is not None:
        detay.Viewport.SetCameraTarget(bb.Center, True)
        detay.DetailGeometry.IsProjectionLocked = True
        detay.DetailGeometry.SetScale(olcek, Rhino.UnitSystem.Millimeters,
                                      1.0, Rhino.UnitSystem.Millimeters)
        detay.CommitViewportChanges()
        detay.CommitChanges()

    # cerceve + baslik bandi
    try:
        cerceve = rg.Rectangle3d(rg.Plane.WorldXY, rg.Point3d(K, K, 0),
                                 rg.Point3d(W - K, H - K, 0)).ToNurbsCurve()
        sayfaya_ekle(sayfa, cerceve, kat["Kesilen"])
        bant = rg.LineCurve(rg.Point3d(K, K + B, 0), rg.Point3d(W - K, K + B, 0))
        sayfaya_ekle(sayfa, bant, kat["Gorunen"])
        te = yazi_nesnesi("{}   OLCEK 1/{}".format(ad, olcek),
                          rg.Point3d(K + 5 * sayfa_carpan, K + 8 * sayfa_carpan, 0),
                          5.0 * sayfa_carpan)
        if te is not None:
            sayfaya_ekle(sayfa, te, kat["Yazi"])
    except Exception as e:
        print("Pafta cercevesi eklenemedi: {}".format(e))

    sayfa.Redraw()
    return sayfa, olcek


# ------------------------------------------------- olcu / aks / kot isaretleri --
def olcu_stili(olcek):
    """Kagitta 2 mm yazi, egik cizgi (tick) ok, cm cinsinden olcu."""
    ad = "OLCEKLI 1-{}".format(olcek)
    try:
        ds = doc.DimStyles.FindName(ad)
        if ds is not None:
            return ds
    except Exception:
        pass
    ds = rd.DimensionStyle()
    ds.Name = ad
    ayarlar = [
        ("TextHeight", mm_to_model(2.0)),
        ("ArrowLength", mm_to_model(1.5)),
        ("ExtensionLineExtension", mm_to_model(1.5)),
        ("ExtensionLineOffset", mm_to_model(1.0)),
        ("TextGap", mm_to_model(0.8)),
        ("DimensionScale", float(olcek)),
        ("LengthResolution", 0),
    ]
    for alan, deger in ayarlar:
        try:
            setattr(ds, alan, deger)
        except Exception:
            pass
    try:
        tick = rd.DimensionStyle.ArrowType.Tick
        ds.ArrowType1 = tick
        ds.ArrowType2 = tick
    except Exception:
        pass
    try:   # olculeri cm yaz (Turkiye'deki uygulama projesi alisikanligi)
        ds.DimensionLengthDisplay = rd.DimensionStyle.LengthDisplay.Centimeters
    except Exception:
        pass
    idx = doc.DimStyles.Add(ds, False)
    if idx < 0:
        return doc.DimStyles.Current
    return doc.DimStyles[idx]


def birlestir(degerler, esik):
    """Birbirine 'esik'ten yakin degerleri tek degerde toplar (sirali dondurur)."""
    out = []
    for d in sorted(degerler):
        if out and d - out[-1] < esik:
            continue
        out.append(d)
    return out


def koseler(egri):
    noktalar = []
    try:
        parcalar = egri.DuplicateSegments()
    except Exception:
        parcalar = None
    if not parcalar:
        parcalar = [egri]
    for p in parcalar:
        noktalar.append(p.PointAtStart)
        noktalar.append(p.PointAtEnd)
    return noktalar


def seviye_metni(h_m):
    if abs(h_m) < 0.005:
        return u"±0.00"
    return "{:+.2f}".format(h_m)


def akslari_bul(breps, zemin, bb_model):
    """1.20 m'de yatay kesit alir; ince uzun kesitler (duvar) ve kucuk kareler
    (kolon) eksenlerinden aks cikarir. Bulamazsa bina dis kenarlarini kullanir."""
    duz = rg.Plane(rg.Point3d(0, 0, zemin + m_to_model(1.2)), rg.Vector3d.ZAxis)
    xs, ys = [], []
    ince, kolon, uzun = m_to_model(0.6), m_to_model(1.0), m_to_model(1.5)
    for c in kesit_egrileri(breps, duz):
        if not c.IsClosed:
            continue
        b = c.GetBoundingBox(True)
        w, h = b.Max.X - b.Min.X, b.Max.Y - b.Min.Y
        cx, cy = (b.Min.X + b.Max.X) / 2.0, (b.Min.Y + b.Max.Y) / 2.0
        if w <= kolon and h <= kolon:
            xs.append(cx)
            ys.append(cy)
        elif w <= ince and h >= max(2 * w, uzun):
            xs.append(cx)
        elif h <= ince and w >= max(2 * h, uzun):
            ys.append(cy)
    birles = m_to_model(0.3)
    xs, ys = birlestir(xs, birles), birlestir(ys, birles)
    if len(xs) < 2:
        xs = [bb_model.Min.X, bb_model.Max.X]
    if len(ys) < 2:
        ys = [bb_model.Min.Y, bb_model.Max.Y]
    return xs, ys


def akslari_oku(metin, baslangic, otomatik):
    """'5,5,4' -> baslangic, +5, +10, +14 (m). 'oto' -> otomatik, 'yok' -> []."""
    metin = (metin or "oto").strip().lower()
    if metin in ("", "oto", "otomatik"):
        return otomatik
    if metin in ("yok", "-", "0"):
        return []
    out = [baslangic]
    for p in metin.replace(";", ",").split(","):
        p = p.strip()
        if not p:
            continue
        try:
            out.append(out[-1] + m_to_model(float(p)))
        except ValueError:
            pass
    return out


def kotlari_bul(breps, zemin, ust):
    """Yukari bakan, 2 m2'den buyuk yatay yuzleri (doseme ustleri) kot sayar."""
    zs = [zemin, ust]
    esik = m_to_model(1.0) ** 2 * 2.0
    for b in breps:
        for f in b.Faces:
            try:
                if not f.IsPlanar(TOL):
                    continue
                ok, pl = f.TryGetPlane(TOL)
                if not ok:
                    continue
                n = rg.Vector3d(pl.Normal)
                if f.OrientationIsReversed:
                    n.Reverse()
                if n.Z < 0.999:
                    continue
                amp = rg.AreaMassProperties.Compute(f.DuplicateFace(False))
                if amp is not None and amp.Area >= esik:
                    zs.append(pl.OriginZ)
            except Exception:
                continue
    return birlestir(zs, m_to_model(0.10))


class Isaretleyici(object):
    """Bir cizime olcu, aks, kot ve kesit hatti ekler."""

    def __init__(self, ad, kat, grup, olcek, donustur, bb):
        self.ad, self.kat, self.grup = ad, kat, grup
        self.s = mm_to_model(float(olcek))          # kagitta 1 mm, model biriminde
        self.ds = olcu_stili(olcek)
        self.donustur = donustur
        self.bb = rg.BoundingBox(bb.Min, bb.Max)    # cizgilerin kutusu
        self.toplam = rg.BoundingBox(bb.Min, bb.Max)  # isaretlerle buyuyen kutu

    # -- temel ekleme
    def _ekle(self, geo, katman_adi):
        if geo is None:
            return
        a = nitelik(self.kat[katman_adi])
        if isinstance(geo, rg.TextEntity):
            gid = doc.Objects.AddText(geo, a)
        elif isinstance(geo, rg.LinearDimension):
            gid = doc.Objects.AddLinearDimension(geo, a)
        else:
            gid = doc.Objects.Add(geo, a)
        if gid != System.Guid.Empty:
            doc.Groups.AddToGroup(self.grup, gid)
            try:
                self.toplam.Union(geo.GetBoundingBox(True))
            except Exception:
                pass

    def cizgi(self, a, b, katman_adi):
        self._ekle(rg.LineCurve(a, b), katman_adi)

    def yazi(self, metin, nokta, yukseklik_mm, katman_adi, ortala=True):
        te = yazi_nesnesi(metin, nokta, yukseklik_mm * self.s, ortala)
        self._ekle(te, katman_adi)

    def olcu(self, p1, p2, cizgi_noktasi):
        try:
            d = rg.LinearDimension.Create(rg.AnnotationType.Aligned, self.ds, rg.Plane.WorldXY,
                                          rg.Vector3d.XAxis, p1, p2, cizgi_noktasi, 0.0)
            self._ekle(d, "Olcu")
        except Exception:
            try:
                gid = rs.AddLinearDimension(p1, p2, cizgi_noktasi)
                if gid:
                    rs.ObjectLayer(gid, doc.Layers[self.kat["Olcu"]].FullPath)
                    doc.Groups.AddToGroup(self.grup, gid)
            except Exception:
                pass

    def zincir_yatay(self, xs, y_tabani, y_cizgi):
        esik = m_to_model(0.05)
        xs = birlestir(xs, esik)
        for i in range(len(xs) - 1):
            p1 = rg.Point3d(xs[i], y_tabani, 0)
            p2 = rg.Point3d(xs[i + 1], y_tabani, 0)
            self.olcu(p1, p2, rg.Point3d((xs[i] + xs[i + 1]) / 2.0, y_cizgi, 0))

    def zincir_dusey(self, ys, x_tabani, x_cizgi):
        esik = m_to_model(0.05)
        ys = birlestir(ys, esik)
        for i in range(len(ys) - 1):
            p1 = rg.Point3d(x_tabani, ys[i], 0)
            p2 = rg.Point3d(x_tabani, ys[i + 1], 0)
            self.olcu(p1, p2, rg.Point3d(x_cizgi, (ys[i] + ys[i + 1]) / 2.0, 0))

    # -- aks balonu
    def aks(self, a, b, balon_merkez, etiket):
        self.cizgi(a, b, "Aks")
        r = 4.0 * self.s
        self._ekle(rg.Circle(balon_merkez, r).ToNurbsCurve(), "Aks")
        self.yazi(etiket, balon_merkez, 3.0, "Aks")

    # -- kot isareti (kesit / gorunus): ucgen + cizgi + yazi
    def kot_dusey(self, y, h_m):
        s = self.s
        x = self.bb.Max.X + 10 * s
        self.cizgi(rg.Point3d(self.bb.Max.X + 2 * s, y, 0), rg.Point3d(x + 14 * s, y, 0), "Kot")
        pl = rg.Polyline()
        for px, py in ((x, y), (x - 1.5 * s, y + 2.5 * s), (x + 1.5 * s, y + 2.5 * s), (x, y)):
            pl.Add(px, py, 0)
        self._ekle(pl.ToNurbsCurve(), "Kot")
        self.yazi(seviye_metni(h_m), rg.Point3d(x + 2.5 * s, y + 1.2 * s, 0), 2.5, "Kot", False)

    # -- kot isareti (plan): cerceveli yazi
    def kot_plan(self, nokta, h_m):
        s = self.s
        metin = seviye_metni(h_m)
        w, h = (len(metin) * 1.8 + 3) * s, 5 * s
        kutu_ = rg.Rectangle3d(rg.Plane(nokta, rg.Vector3d.ZAxis), rg.Interval(-w / 2, w / 2),
                               rg.Interval(-h / 2, h / 2)).ToNurbsCurve()
        self._ekle(kutu_, "Kot")
        self.yazi(metin, nokta, 2.5, "Kot")


def isaretle_plan(isr, kesilen, aks_x, aks_y, zemin, kotlar, kesme_z, kesit_hatlari):
    s, bb = isr.s, isr.bb
    z0 = zemin

    # akslar (dunya -> cizim)
    ax = [(i, isr.donustur(rg.Point3d(x, 0, z0)).X) for i, x in enumerate(aks_x)]
    ay = [(i, isr.donustur(rg.Point3d(0, y, z0)).Y) for i, y in enumerate(aks_y)]

    # olcu zincirleri: alt (X) ve sol (Y)
    noktalar = []
    for c in kesilen:
        noktalar.extend(koseler(c))
    xs = [p.X for p in noktalar] or [bb.Min.X, bb.Max.X]
    ys = [p.Y for p in noktalar] or [bb.Min.Y, bb.Max.Y]
    alt, sol = bb.Min.Y - 2 * s, bb.Min.X - 2 * s
    isr.zincir_yatay(xs, alt, bb.Min.Y - 8 * s)
    isr.zincir_dusey(ys, sol, bb.Min.X - 8 * s)
    if len(ax) >= 2:
        isr.zincir_yatay([v for _, v in ax], alt, bb.Min.Y - 15 * s)
    if len(ay) >= 2:
        isr.zincir_dusey([v for _, v in ay], sol, bb.Min.X - 15 * s)
    isr.zincir_yatay([min(xs), max(xs)], alt, bb.Min.Y - 22 * s)
    isr.zincir_dusey([min(ys), max(ys)], sol, bb.Min.X - 22 * s)

    # aks cizgileri ve balonlar (ust ve sag)
    for i, x in ax:
        ust = bb.Max.Y + 8 * s
        isr.aks(rg.Point3d(x, bb.Min.Y - 3 * s, 0), rg.Point3d(x, ust, 0),
                rg.Point3d(x, ust + 4 * s, 0), str(i + 1))
    for i, y in ay:
        sag = bb.Max.X + 8 * s
        isr.aks(rg.Point3d(bb.Min.X - 3 * s, y, 0), rg.Point3d(sag, y, 0),
                rg.Point3d(sag + 4 * s, y, 0), "ABCDEFGHIJKLMNOPRSTUVYZ"[i % 23])

    # kat kotu: kesim kotunun altindaki en yakin doseme
    alt_kotlar = [z for z in kotlar if z <= kesme_z + TOL]
    doseme = max(alt_kotlar) if alt_kotlar else zemin
    isr.kot_plan(rg.Point3d(bb.Min.X + 12 * s, bb.Min.Y + 6 * s, 0),
                 (doseme - zemin) / m_to_model(1.0))

    # kesit hatlari
    for harf, p1, p2, n in kesit_hatlari:
        a = isr.donustur(rg.Point3d(p1.X, p1.Y, z0))
        b = isr.donustur(rg.Point3d(p2.X, p2.Y, z0))
        yon = isr.donustur(rg.Point3d(p1.X + n.X, p1.Y + n.Y, z0)) - a
        yon.Unitize()
        isr.cizgi(a, b, "Kesit hatti")
        for uc in (a, b):
            ok_ucu = uc + yon * (6 * s)
            isr.cizgi(uc, ok_ucu, "Kesit hatti")
            isr.yazi(harf, ok_ucu + yon * (3 * s), 3.5, "Kesit hatti")


def isaretle_dusey(isr, aks_x, aks_y, zemin, kotlar, duzlem, bb_model):
    s, bb = isr.s, isr.bb
    merkez = bb_model.Center

    # kotlar: sag tarafta isaret, sol tarafta kat yukseklikleri zinciri
    ys = []
    for z in kotlar:
        y = isr.donustur(rg.Point3d(merkez.X, merkez.Y, z)).Y
        ys.append(y)
        isr.kot_dusey(y, (z - zemin) / m_to_model(1.0))
    if len(ys) >= 2:
        sol = bb.Min.X - 2 * s
        isr.zincir_dusey(ys, sol, bb.Min.X - 8 * s)
        isr.zincir_dusey([min(ys), max(ys)], sol, bb.Min.X - 15 * s)

    # akslar: cizim duzlemini kesen akslar
    R = bb_model.Diagonal.Length * 2.0
    bulunan = []
    for i, x in enumerate(aks_x):
        hat = rg.Line(rg.Point3d(x, merkez.Y - R, zemin), rg.Point3d(x, merkez.Y + R, zemin))
        bulunan.append((str(i + 1), hat))
    for i, y in enumerate(aks_y):
        hat = rg.Line(rg.Point3d(merkez.X - R, y, zemin), rg.Point3d(merkez.X + R, y, zemin))
        bulunan.append(("ABCDEFGHIJKLMNOPRSTUVYZ"[i % 23], hat))

    xs = []
    for etiket, hat in bulunan:
        yon = hat.Direction
        yon.Unitize()
        nn = duzlem.Normal
        if abs(yon.X * nn.X + yon.Y * nn.Y + yon.Z * nn.Z) < 0.05:   # aks duzleme paralel
            continue
        ok, t = rg.Intersect.Intersection.LinePlane(hat, duzlem)
        if not ok:
            continue
        x = isr.donustur(hat.PointAt(t)).X
        if x < bb.Min.X - 2 * s or x > bb.Max.X + 2 * s:
            continue
        xs.append(x)
        ust = bb.Max.Y + 8 * s
        isr.aks(rg.Point3d(x, bb.Min.Y - 3 * s, 0), rg.Point3d(x, ust, 0),
                rg.Point3d(x, ust + 4 * s, 0), etiket)
    if len(xs) >= 2:
        isr.zincir_yatay(xs, bb.Min.Y - 2 * s, bb.Min.Y - 8 * s)


# --------------------------------------------------------------- tek cizim --
def cizim_uret(ad, breps, yon, yukari, kesme_duzlemi, konum, olcek, uyarilar, baglam):
    """Bir plan / kesit / gorunus uretir; yerlesim kutusunu dondurur."""
    if kesme_duzlemi is not None:
        govde = kes(breps, kesme_duzlemi)
        kesitler = kesit_egrileri(breps, kesme_duzlemi)
    else:
        govde, kesitler = breps, []

    if not govde:
        uyarilar.append("{}: kesim duzleminin altinda/arkasinda geometri yok.".format(ad))
        return None

    hld, gorunen = make2d(govde, yon, yukari)
    if hld is None:
        uyarilar.append("{}: Make2D hesaplanamadi.".format(ad))
        return None

    kesilen = kesitleri_sayfaya(hld, kesitler) if kesitler else []
    gorunen = tekrari_ayikla(gorunen, kesilen)
    if not gorunen and not kesilen:
        uyarilar.append("{}: cizgi cikmadi.".format(ad))
        return None

    # yerlesim: cizimin sol-alt kosesi 'konum'a gelsin
    bb = kutu(gorunen + kesilen)
    tasi = rg.Transform.Translation(konum.X - bb.Min.X, konum.Y - bb.Min.Y, -bb.Min.Z)
    for c in gorunen + kesilen:
        c.Transform(tasi)
    bb.Transform(tasi)

    duzle = rg.Transform.PlanarProjection(rg.Plane.WorldXY)

    def donustur(p):
        q = rg.Point3d(p)
        q.Transform(hld.WorldToHiddenLine)
        q.Transform(duzle)
        q.Transform(tasi)
        return q

    kat = cizim_katmanlari(ad)
    grup = doc.Groups.Add(ad)

    def ekle(geo, layer):
        gid = doc.Objects.Add(geo, nitelik(layer))
        if gid != System.Guid.Empty:
            doc.Groups.AddToGroup(grup, gid)

    for c in gorunen:
        ekle(c, kat["Gorunen"])
    for c in kesilen:
        ekle(c, kat["Kesilen"])

    kapali = [c for c in kesilen if c.IsClosed and c.IsPlanar()]
    idx = solid_tarama_indeksi()
    if kapali and idx >= 0:
        try:
            for h in rg.Hatch.Create(kapali, idx, 0.0, 1.0, TOL) or []:
                ekle(h, kat["Tarama"])
        except Exception as e:
            uyarilar.append("{}: tarama eklenemedi ({}).".format(ad, e))

    # olcu, aks, kot, kesit hatti
    isr = Isaretleyici(ad, kat, grup, olcek, donustur, bb)
    try:
        if abs(yon.Z) > 0.9:   # plan
            isaretle_plan(isr, kesilen, baglam["aks_x"], baglam["aks_y"], baglam["zemin"],
                          baglam["kotlar"], kesme_duzlemi.OriginZ, baglam["kesit_hatlari"])
        else:
            duzlem = kesme_duzlemi
            if duzlem is None:
                duzlem = rg.Plane(baglam["bb_model"].Center, yon)
            isaretle_dusey(isr, baglam["aks_x"], baglam["aks_y"], baglam["zemin"],
                           baglam["kotlar"], duzlem, baglam["bb_model"])
    except Exception as e:
        uyarilar.append("{}: isaretler eklenirken hata ({}).".format(ad, e))
    bb_tum = isr.toplam

    # model alanindaki baslik (paftada 4 mm)
    te = yazi_nesnesi(ad, rg.Point3d(bb_tum.Min.X, bb_tum.Min.Y - 8 * isr.s, 0), 4.0 * isr.s)
    if te is not None:
        tid = doc.Objects.AddText(te, nitelik(kat["Yazi"]))
        if tid != System.Guid.Empty:
            doc.Groups.AddToGroup(grup, tid)
            bb_tum.Union(te.GetBoundingBox(True))

    sayfa, gercek_olcek = pafta_olustur(ad, bb_tum, olcek, kat)
    if gercek_olcek != olcek:
        uyarilar.append("{}: A3'e sigmadigi icin pafta 1/{} yapildi; olcu yazilari 1/{} "
                        "boyutunda kaldi, gerekirse betigi 1/{} ile yeniden calistir.".format(
                            ad, gercek_olcek, olcek, gercek_olcek))
    return bb_tum


# ------------------------------------------------------------------- akis ---
def kullanicidan_kesitler():
    kesitler = []
    harfler = "ABCDEFGH"
    for h in harfler:
        p1 = rs.GetPoint("{h}-{h} kesit hattinin 1. noktasi (Enter = bitti)".format(h=h))
        if p1 is None:
            break
        p2 = rs.GetPoint("{h}-{h} kesit hattinin 2. noktasi".format(h=h), p1)
        if p2 is None:
            break
        p3 = rs.GetPoint("Bakis yonu: kesitin BAKILACAK tarafina tikla", p2)
        if p3 is None:
            break
        hat = rg.Vector3d(p2.X - p1.X, p2.Y - p1.Y, 0)
        if hat.IsTiny():
            print("Kesit hatti cok kisa, atlandi.")
            continue
        n = rg.Vector3d.CrossProduct(hat, rg.Vector3d.ZAxis)
        n.Unitize()
        if (p3.X - p1.X) * n.X + (p3.Y - p1.Y) * n.Y < 0:
            n.Reverse()
        kesitler.append((h, rg.Point3d(p1.X, p1.Y, 0), rg.Point3d(p2.X, p2.Y, 0), n))
        try:
            k = katman(KATMAN_KOK + "::Kesit hatlari", (200, 0, 0), 0.35)
            doc.Objects.AddLine(rg.Line(p1, p2), nitelik(k))
            te = yazi_nesnesi(h, rg.Point3d(p1.X, p1.Y, p1.Z), mm_to_model(250))
            if te is not None:
                doc.Objects.AddText(te, nitelik(k))
        except Exception:
            pass
        doc.Views.Redraw()
    return kesitler


def main():
    uyarilar = []
    ids = rs.GetObjects("Cizilecek nesneleri sec (Enter = tum gorunur nesneler)",
                        preselect=True)
    if not ids:
        ids = rs.NormalObjects() or []
    ids = [i for i in ids if not rs.ObjectLayer(i).startswith(KATMAN_KOK)]
    if not ids:
        SON_RAPOR[0] = "Cizilecek nesne yok (secim bos ya da tum nesneler gizli/kilitli)."
        return

    breps = breplere_cevir(ids, uyarilar)
    if not breps:
        SON_RAPOR[0] = "Secimde kati/yuzey/mesh bulunamadi.\n" + "\n".join(uyarilar)
        return
    bb_model = kutu(breps)
    zemin = bb_model.Min.Z

    olcek = rs.GetInteger("Pafta olcegi  1/", 50, 1, 5000)
    if olcek is None:
        SON_RAPOR[0] = "Iptal edildi."
        return
    kotlar = rs.GetString("Plan kesim kotlari (m, zemine gore, virgulle; bos = plan yok)", "1.2")
    gorunus = rs.GetString("Gorunusler: G=Guney K=Kuzey D=Dogu B=Bati (bos = yok)", "GKDB")
    aks_x_metin = rs.GetString("Dusey akslar 1,2,3: bina sol kenarindan araliklar "
                               "(m, orn 5,5,4) | oto | yok", "oto")
    aks_y_metin = rs.GetString("Yatay akslar A,B,C: bina alt kenarindan araliklar "
                               "(m, orn 6,6) | oto | yok", "oto")
    kesitler = kullanicidan_kesitler()

    Rhino.RhinoApp.SetCommandPrompt("Akslar ve kotlar bulunuyor...")
    oto_x, oto_y = akslari_bul(breps, zemin, bb_model)
    baglam = {
        "aks_x": akslari_oku(aks_x_metin, bb_model.Min.X, oto_x),
        "aks_y": akslari_oku(aks_y_metin, bb_model.Min.Y, oto_y),
        "kotlar": kotlari_bul(breps, zemin, bb_model.Max.Z),
        "zemin": zemin,
        "bb_model": bb_model,
        "kesit_hatlari": [(h, p1, p2, n) for h, p1, p2, n in kesitler],
    }

    isler = []   # (ad, yon, yukari, kesme_duzlemi)
    for parca in (kotlar or "").replace(";", ",").split(","):
        parca = parca.strip().replace(" ", "")
        if not parca:
            continue
        try:
            h = float(parca)
        except ValueError:
            uyarilar.append("Gecersiz kot: {}".format(parca))
            continue
        z = zemin + m_to_model(h)
        duzlem = rg.Plane(rg.Point3d(0, 0, z), rg.Vector3d.ZAxis)   # ustu atilir
        isler.append(("PLAN {:+.2f}".format(h), rg.Vector3d(0, 0, -1), rg.Vector3d.YAxis, duzlem))

    for h, p1, p2, n in kesitler:
        ters_n = rg.Vector3d(n)
        ters_n.Reverse()
        duzlem = rg.Plane(p1, ters_n)                                # bakana yakin taraf atilir
        isler.append(("KESIT {h}-{h}".format(h=h), n, rg.Vector3d.ZAxis, duzlem))

    yonler = {
        "G": ("GUNEY GORUNUS", rg.Vector3d(0, 1, 0)),
        "K": ("KUZEY GORUNUS", rg.Vector3d(0, -1, 0)),
        "D": ("DOGU GORUNUS", rg.Vector3d(-1, 0, 0)),
        "B": ("BATI GORUNUS", rg.Vector3d(1, 0, 0)),
    }
    for harf in (gorunus or "").upper():
        if harf in yonler:
            ad, yon = yonler[harf]
            isler.append((ad, yon, rg.Vector3d.ZAxis, None))

    if not isler:
        SON_RAPOR[0] = "Uretilecek cizim secilmedi (plan kotu, gorunus ya da kesit girilmedi)."
        return

    bosluk = max(bb_model.Diagonal.Length * 0.25, m_to_model(2.0))
    konum = rg.Point3d(bb_model.Max.X + bosluk, bb_model.Min.Y, 0)

    undo = doc.BeginUndoRecord("Olcekli cizim")
    uretilen = 0
    try:
        for ad, yon, yukari, duzlem in isler:
            Rhino.RhinoApp.SetCommandPrompt("Hesaplaniyor: {}".format(ad))
            bb = cizim_uret(ad, breps, yon, yukari, duzlem, konum, olcek, uyarilar, baglam)
            if bb is not None:
                uretilen += 1
                konum = rg.Point3d(bb.Max.X + bosluk, konum.Y, 0)
    finally:
        doc.EndUndoRecord(undo)

    doc.Views.Redraw()
    print("{} cizim uretildi; Layout sekmelerinde A3 paftalar acildi.".format(uretilen))
    print("Akslar: {} dusey, {} yatay | Kotlar: {}".format(
        len(baglam["aks_x"]), len(baglam["aks_y"]),
        ", ".join(seviye_metni((z - zemin) / m_to_model(1.0)) for z in baglam["kotlar"])))
    for u in uyarilar:
        print("  ! " + u)
    SON_RAPOR[0] = "{} cizim uretildi. Modelin sagina bakin; Layout sekmeleri acildi.\n\n{}".format(
        uretilen, "\n".join("! " + u for u in uyarilar) or "Uyari yok.")


def calistir():
    """Her durumda gorunur geri bildirim verir (Rhino 8'de cikti bazen
    yalnizca ScriptEditor konsoluna duser)."""
    import traceback
    print("Olcekli cizim betigi basladi (surum 3).")
    try:
        main()
    except Exception:
        hata = traceback.format_exc()
        print(hata)
        try:
            Rhino.UI.Dialogs.ShowMessage("Olcekli cizim HATA:\n\n" + hata, "Olcekli cizim")
        except Exception:
            rs.MessageBox("Olcekli cizim HATA:\n\n" + hata, 0, "Olcekli cizim")
        return
    try:
        Rhino.UI.Dialogs.ShowMessage(SON_RAPOR[0] or "Bitti.", "Olcekli cizim")
    except Exception:
        rs.MessageBox(SON_RAPOR[0] or "Bitti.", 0, "Olcekli cizim")


calistir()
