#! python3
# -*- coding: utf-8 -*-
"""
Olcekli Cizim Ureticisi - Rhino 8 (Windows / Mac)

Secilen 3B modelden su cizimleri uretir:
  * PLAN      : verilen kotlarda yatay kesit (kesilen elemanlar kalin + siyah tarama)
  * KESIT     : iki noktayla tanimlanan dusey kesit (A-A, B-B ...)
  * GORUNUS   : Guney / Kuzey / Dogu / Bati cepheleri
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
OLCEKLER = [20, 50, 100, 200, 500, 1000]
PAFTA_W, PAFTA_H = 420.0, 297.0          # A3 yatay, mm
PAFTA_KENAR = 10.0                       # mm
BASLIK_YUKSEKLIK = 22.0                  # mm (alt bant)

# ad: (kalem kalinligi mm, renk RGB)
KALEMLER = {
    "Kesilen": (0.50, (0, 0, 0)),
    "Gorunen": (0.18, (70, 70, 70)),
    "Tarama":  (0.00, (30, 30, 30)),
    "Yazi":    (0.18, (0, 0, 0)),
}

doc = sc.doc
TOL = doc.ModelAbsoluteTolerance
SILUET_YOK = getattr(rg.SilhouetteType, "None")   # "None" Python'da anahtar kelime


# ---------------------------------------------------------------- yardimci --
def mm_to_model(mm):
    return mm * Rhino.RhinoMath.UnitScale(Rhino.UnitSystem.Millimeters, doc.ModelUnitSystem)


def m_to_model(m):
    return m * Rhino.RhinoMath.UnitScale(Rhino.UnitSystem.Meters, doc.ModelUnitSystem)


def katman(yol, renk=(0, 0, 0), kalinlik=0.0):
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
            idx = doc.Layers.Add(L)
        ust_id = doc.Layers[idx].Id
    return idx


def cizim_katmanlari(cizim_adi):
    out = {}
    for ad, (kalinlik, renk) in KALEMLER.items():
        out[ad] = katman(KATMAN_KOK + "::" + cizim_adi + "::" + ad, renk, kalinlik)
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
def yazi_nesnesi(metin, nokta, yukseklik):
    try:
        te = rg.TextEntity.Create(metin, rg.Plane(nokta, rg.Vector3d.ZAxis),
                                  doc.DimStyles.Current, False, 0, 0)
        te.TextHeight = yukseklik
        return te
    except Exception:
        return None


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


# --------------------------------------------------------------- tek cizim --
def cizim_uret(ad, breps, yon, yukari, kesme_duzlemi, konum, olcek, uyarilar):
    """Bir plan / kesit / gorunus uretir; (yerlesim kutusu, sayfa) dondurur."""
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

    # model alanindaki baslik (paftadaki 5 mm'ye denk)
    te = yazi_nesnesi(ad, rg.Point3d(bb.Min.X, bb.Min.Y - mm_to_model(10.0 * olcek), 0),
                      mm_to_model(4.0 * olcek))
    if te is not None:
        tid = doc.Objects.AddText(te, nitelik(kat["Yazi"]))
        if tid != System.Guid.Empty:
            doc.Groups.AddToGroup(grup, tid)

    sayfa, gercek_olcek = pafta_olustur(ad, bb, olcek, kat)
    if gercek_olcek != olcek:
        uyarilar.append("{}: A3'e sigmadigi icin 1/{} yerine 1/{} kullanildi.".format(
            ad, olcek, gercek_olcek))
    return bb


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
        kesitler.append(("KESIT {h}-{h}".format(h=h), rg.Point3d(p1.X, p1.Y, 0), n))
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
        print("Cizilecek nesne yok.")
        return

    breps = breplere_cevir(ids, uyarilar)
    if not breps:
        print("Secimde kati/yuzey/mesh bulunamadi.")
        return
    bb_model = kutu(breps)
    zemin = bb_model.Min.Z

    olcek = rs.GetInteger("Pafta olcegi  1/", 50, 1, 5000)
    if olcek is None:
        return
    kotlar = rs.GetString("Plan kesim kotlari (m, zemine gore, virgulle; bos = plan yok)", "1.2")
    gorunus = rs.GetString("Gorunusler: G=Guney K=Kuzey D=Dogu B=Bati (bos = yok)", "GKDB")
    kesitler = kullanicidan_kesitler()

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

    for ad, nokta, n in kesitler:
        ters_n = rg.Vector3d(n)
        ters_n.Reverse()
        duzlem = rg.Plane(nokta, ters_n)                             # bakana yakin taraf atilir
        isler.append((ad, n, rg.Vector3d.ZAxis, duzlem))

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
        print("Uretilecek cizim secilmedi.")
        return

    bosluk = max(bb_model.Diagonal.Length * 0.25, m_to_model(2.0))
    konum = rg.Point3d(bb_model.Max.X + bosluk, bb_model.Min.Y, 0)

    undo = doc.BeginUndoRecord("Olcekli cizim")
    uretilen = 0
    try:
        for ad, yon, yukari, duzlem in isler:
            Rhino.RhinoApp.SetCommandPrompt("Hesaplaniyor: {}".format(ad))
            bb = cizim_uret(ad, breps, yon, yukari, duzlem, konum, olcek, uyarilar)
            if bb is not None:
                uretilen += 1
                konum = rg.Point3d(bb.Max.X + bosluk, konum.Y, 0)
    finally:
        doc.EndUndoRecord(undo)

    doc.Views.Redraw()
    print("{} cizim uretildi; Layout sekmelerinde A3 paftalar acildi.".format(uretilen))
    for u in uyarilar:
        print("  ! " + u)


if __name__ == "__main__":
    main()
