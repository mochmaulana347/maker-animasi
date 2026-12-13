#!/usr/bin/env python3
"""Potong sheet karakter 2D user jadi aset PNG transparan per bagian rig.

Sumber (gambar asli user, TIDAK digambar ulang):
  sheet pemuda : turnaround kaos kuning depan/samping/belakang + ekspresi
                 senang/sedih/kaget/marah + topi/helm hijau/tas/jas hujan/
                 sarung/peci (latar abu-abu)
  sheet warga  : Pak RT, Ibu kerudung, Kakek sarung, Bapak Ronda/Linmas,
                 Pemuda/Ojol hijau, Anak SD + properti kampung + ekspresi
                 Pak RT senang/Ibu kaget/Kakek sedih/Pemuda marah (latar putih)
  sheet sb1/sb2: samping+belakang 6 warga (docs/aset/warga-samping-
                 belakang-1/2.png, latar putih, profil menghadap kiri
                 di-flip saat simpan seperti pemuda)

Cara: matte latar dengan flood-fill dari tepi (putih/abu di dalam karakter
aman karena outline menghalangi), deteksi kotak objek via komponen
terhubung, lalu crop per bagian rig (kepala/badan/lengan atas-bawah/kaki
atas-bawah/sepatu) — lengan dipotong sebagai persegi panjang terputar
sepanjang segmen bahu->siku->pergelangan supaya tegak lurus dengan pivot
sendi di ujung atas. Hasil:
  ui/assets/characters/<id>/parts/*.png   potongan transparan
  ui/assets/characters/<id>/character.json data preset (asetGambar)
  ui/assets/characters/<id>/thumbnail.png  badan utuh untuk creator
  ui/assets/characters/_properti/*.png     properti/aksesori potongan
  blok PRESET di ui/modul/karakter2d.js + registri GAMBAR di
  ui/modul/properti.js dibangkitkan ulang di antara penanda MULAI/SELESAI.

Kepala dipotong memanjang ke bawah pivot leher sebagai stub leher/kerah
taper (overlap badan) dan sisa dagu di crop torso dihapus, supaya
menengok/angguk/geleng tidak membuka celah atau meninggalkan dagu statis.
Kepala ekspresi warga (terpotong di dagu di sheet) diberi stub yang sama
dari potongan depan karakternya.

Pakai: python3 scripts/potong-aset2d.py [sheet-pemuda.png] [sheet-warga.jpg]
       [sheet-sb1.png] [sheet-sb2.png]
Butuh: Pillow, numpy, scipy.
"""
import json
import math
import os
import sys
from collections import deque

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

AKAR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR_KARAKTER = os.path.join(AKAR, 'ui', 'assets', 'characters')
T = 2.68  # tinggi karakter dalam satuan rig (proporsi 1)


# ---------------------------------------------------------------- matte
def _flood(kandidat):
    h, w = kandidat.shape
    terlihat = np.zeros((h, w), bool)
    dq = deque()
    for x in range(w):
        for y in (0, h - 1):
            if kandidat[y, x] and not terlihat[y, x]:
                terlihat[y, x] = True
                dq.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if kandidat[y, x] and not terlihat[y, x]:
                terlihat[y, x] = True
                dq.append((y, x))
    while dq:
        y, x = dq.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and kandidat[ny, nx] \
                    and not terlihat[ny, nx]:
                terlihat[ny, nx] = True
                dq.append((ny, nx))
    return terlihat


def matte(path, jenis):
    """RGBA dengan latar transparan. jenis 'putih' | 'abu'."""
    im = Image.open(path).convert('RGB')
    a = np.asarray(im).astype(int)
    mx, mn = a.max(2), a.min(2)
    if jenis == 'putih':
        kandidat = (mn > 225) & (mx - mn < 26)
    else:  # abu + bayangan: saturasi rendah, outline/teks gelap menghalangi
        kandidat = (mx - mn < 22) & (mx > 52)
    latar = _flood(kandidat)
    alpha = np.where(latar, 0, 255).astype(np.uint8)
    # erosi 1px membuang halo latar, blur kecil menghaluskan tepi
    alpha = ndimage.binary_erosion(alpha > 0).astype(np.uint8) * 255
    out = im.convert('RGBA')
    out.putalpha(Image.fromarray(alpha).filter(ImageFilter.GaussianBlur(0.7)))
    return out


def komponen(rgba, min_area=800):
    """Daftar (x0,y0,x1,y1,area,label) komponen alpha, urut baca."""
    alpha = np.asarray(rgba)[:, :, 3] > 40
    lab, _ = ndimage.label(alpha)
    hasil = []
    for i, sl in enumerate(ndimage.find_objects(lab), 1):
        area = int((lab[sl] == i).sum())
        if area >= min_area:
            y, x = sl
            hasil.append((x.start, y.start, x.stop, y.stop, area, i))
    hasil.sort(key=lambda c: (c[1] // 300, c[0]))
    return hasil, lab


def hanya_komponen(rgba, lab, label):
    """Salinan RGBA yang alphanya hanya komponen `label`."""
    arr = np.asarray(rgba).copy()
    arr[:, :, 3] = np.where(lab == label, arr[:, :, 3], 0)
    return Image.fromarray(arr)


# ---------------------------------------------------------------- crop
def simpan_png(im, path, maks=560):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if max(im.size) > maks:
        s = maks / max(im.size)
        im = im.resize((max(1, round(im.size[0] * s)),
                        max(1, round(im.size[1] * s))), Image.LANCZOS)
    im.save(path, optimize=True)
    return path


def crop_kotak(rgba, kotak):
    x0, y0, x1, y1 = [int(round(v)) for v in kotak]
    return rgba.crop((x0, y0, x1, y1)), (x0, y0, x1, y1)


def crop_segmen(rgba, a, b, lebar, ekst_a=6, ekst_b=6, geser=0):
    """Persegi panjang terputar sepanjang a->b; a di atas, tegak lurus.

    Mengembalikan (gambar, panjang_px). Pivot sendi a ada di
    (lebar/2, ekst_a) pada gambar hasil.
    """
    arr = np.asarray(rgba).astype(np.float32)
    a = np.array(a, float)
    b = np.array(b, float)
    d = b - a
    panjang = float(np.hypot(*d))
    arah = d / panjang
    tegak = np.array([arah[1], -arah[0]])
    out_h = int(round(panjang + ekst_a + ekst_b))
    out_w = int(round(lebar))
    # titik sumber untuk piksel keluaran (u,v):
    #   a + arah*(v-ekst_a) + tegak*(u-lebar/2)
    # affine_transform: input = M @ output + offset, urutan (y,x)
    m = np.array([[arah[1], tegak[1]], [arah[0], tegak[0]]])
    asal = a - arah * ekst_a - tegak * (lebar / 2 - geser)
    offset = np.array([asal[1], asal[0]])
    kanal = []
    for c in range(4):
        kanal.append(ndimage.affine_transform(
            arr[:, :, c], m, offset=offset, output_shape=(out_h, out_w),
            order=1, mode='constant', cval=0))
    hasil = np.stack(kanal, 2)
    hasil[:, :, 3] = np.clip(hasil[:, :, 3], 0, 255)
    return Image.fromarray(hasil.astype(np.uint8)), panjang


def hapus_segmen(rgba, a, b, lebar):
    """Nol-kan alpha di sekitar segmen a->b (mis. lengan dari crop badan)."""
    arr = np.asarray(rgba).copy()
    h, w = arr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    a = np.array(a, float)
    b = np.array(b, float)
    d = b - a
    t = np.clip(((xx - a[0]) * d[0] + (yy - a[1]) * d[1]) /
                max(1.0, float(d @ d)), 0, 1)
    jarak = np.hypot(xx - (a[0] + t * d[0]), yy - (a[1] + t * d[1]))
    arr[jarak < lebar / 2, 3] = 0
    return Image.fromarray(arr)


def taper_leher(im, cx, y_mulai, setengah_awal, setengah_akhir):
    """Di bawah y_mulai hanya kolom tengah yang dipertahankan (stub leher
    meruncing ke kerah): bahu/kerah samping tidak ikut berputar kepala."""
    arr = np.asarray(im).copy()
    h, w = arr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    t = np.clip((yy - y_mulai) / max(1.0, h - y_mulai), 0, 1)
    setengah = setengah_awal + (setengah_akhir - setengah_awal) * t
    arr[(yy > y_mulai) & (np.abs(xx - cx) > setengah), 3] = 0
    return Image.fromarray(arr)


def hapus_dagu(im, cx, y_batas, setengah):
    """Hapus sisa dagu/leher statis di tengah atas crop torso: piksel itu
    milik kepala; tertinggal di torso ia terlihat seperti kepala copot
    saat kepala bergerak. Kerah/bahu di sisi dipertahankan."""
    arr = np.asarray(im).copy()
    h, w = arr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    arr[(yy < y_batas) & (np.abs(xx - cx) < setengah), 3] = 0
    return Image.fromarray(arr)


def pusat_isi_x(im):
    """Pusat massa alpha (x px) 70% baris atas potongan segmen: pivot
    sendi harus di sini, kalau tidak isi mengorbit pivot saat berputar
    dan lengan terlihat copot dari bahu/siku."""
    alpha = np.asarray(im)[:, :, 3].astype(float)
    alpha = alpha[:max(1, int(alpha.shape[0] * 0.7))]
    if alpha.sum() == 0:
        return im.width / 2
    return float((alpha.sum(0) * np.arange(im.width)).sum() / alpha.sum())


def ekstensi_atas(im):
    """Isi baris kosong di atas isi potongan segmen dengan warna piksel
    opak pertama per kolom (bola bahu dari piksel asli). Tanpa ini
    pivot bahu berada di area transparan dan lengan terangkat terlihat
    terlepas dari bahu."""
    arr = np.asarray(im).copy()
    h, w = arr.shape[:2]
    for x in range(w):
        kolom = np.where(arr[:, x, 3] > 40)[0]
        if len(kolom) and 0 < kolom[0] < 0.5 * h:
            # hanya belasan px di atas isi (sekitar pivot), memudar:
            # streak panjang terlihat seperti blok abu di belakang bahu
            mulai = max(0, kolom[0] - 16)
            arr[mulai:kolom[0], x] = arr[kolom[0], x]
            arr[mulai:kolom[0], x, 3] = (
                255 * (np.arange(mulai, kolom[0]) - mulai + 1) /
                (kolom[0] - mulai + 1)).astype(np.uint8)
    return Image.fromarray(arr)


def lebarkan_atas(im, tambah):
    """Lebarkan isi baris atas potongan lengan (dilasi horizontal warna
    tepi, memudar ke bawah): bola bahu/siku supaya segmen proksimal
    tidak terlihat seperti strip tipis saat lengan diangkat."""
    arr = np.asarray(im).copy()
    h, w = arr.shape[:2]
    batas = int(0.55 * h)
    for y in range(batas):
        t = int(round(tambah * (1 - y / max(1, batas))))
        if t <= 0:
            continue
        baris = arr[y, :, 3] > 40
        if not baris.any():
            continue
        x0 = int(np.argmax(baris))
        x1 = w - int(np.argmax(baris[::-1]))
        arr[y, max(0, x0 - t):x0] = arr[y, x0]
        arr[y, x1:min(w, x1 + t)] = arr[y, x1 - 1]
    return Image.fromarray(arr)


def taper_segmen(im, pusat_x, frac_atas, frac_bawah):
    """Runcingkan potongan segmen lengan: buang wedge pola torso di
    sudut jendela crop yang terlihat seperti flap saat lengan berayun.
    frac = setengah lebar dipertahankan / lebar gambar, atas->bawah."""
    arr = np.asarray(im).copy()
    h, w = arr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    frac = frac_atas + (frac_bawah - frac_atas) * (yy / max(1, h - 1))
    arr[np.abs(xx - pusat_x) > frac * w, 3] = 0
    return Image.fromarray(arr)


def tambal_segmen(rgba, a, b, lebar):
    """Hapus segmen a->b dari crop (lengan dari badan/kaki) lalu tambal
    saluran interiornya dengan interpolasi warna tepi kiri-kanan per
    baris. Tanpa tambal, lengan yang berayun membuka lubang latar di
    badan; tambal terlihat seperti lipatan kain di belakang lengan.
    Saluran yang menyentuh siluet luar tetap transparan."""
    arr = np.asarray(rgba).copy().astype(np.float32)
    h, w = arr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    a = np.array(a, float)
    b = np.array(b, float)
    d = b - a
    t = np.clip(((xx - a[0]) * d[0] + (yy - a[1]) * d[1]) /
                max(1.0, float(d @ d)), 0, 1)
    jarak = np.hypot(xx - (a[0] + t * d[0]), yy - (a[1] + t * d[1]))
    mask = (jarak < lebar / 2) & (arr[:, :, 3] > 40)
    asli = arr.copy()
    arr[mask, 3] = 0
    for y in range(h):
        baris = mask[y]
        if not baris.any():
            continue
        x = 0
        while x < w:
            if not baris[x]:
                x += 1
                continue
            x0 = x
            while x < w and baris[x]:
                x += 1
            x1 = x  # run [x0, x1)
            kiri = asli[y, x0 - 2] if x0 >= 2 else None
            kanan = asli[y, x1 + 1] if x1 + 1 < w else None
            if kiri is None or kanan is None or \
                    kiri[3] <= 40 or kanan[3] <= 40:
                continue  # menyentuh siluet: biarkan transparan
            for xi in range(x0, x1):
                u = (xi - x0 + 1) / (x1 - x0 + 1)
                arr[y, xi, :3] = kiri[:3] * (1 - u) + kanan[:3] * u
                arr[y, xi, 3] = 255
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def runs_baris(alpha, y, min_lebar=12):
    baris = alpha[int(y)]
    runs, mulai = [], None
    for x, v in enumerate(baris):
        if v and mulai is None:
            mulai = x
        if mulai is not None and (not v or x == len(baris) - 1):
            akhir = x if not v else x + 1
            if akhir - mulai >= min_lebar:
                runs.append((mulai, akhir))
            mulai = None
    return runs


def r3(v):
    return round(float(v), 3)


def entri(src, ukuran, pivot, anchor=None):
    e = {'src': src, 'ukuran': [r3(ukuran[0]), r3(ukuran[1])],
         'pivot': [r3(pivot[0]), r3(pivot[1])]}
    if anchor is not None:
        e['anchor'] = [r3(anchor[0]), r3(anchor[1])]
    return e


# ---------------------------------------------------------------- karakter
# Fraksi y dari atas badan (diukur dari sheet). kunci opsional:
#   torsoBawah, legAtas, legUpperBawah (hem celana/sarung/dress),
#   legLowerAda, feetAtas, lutut (fraksi sendi lutut), pergelanganY
KONFIG = {
    'pak-rt-2d': dict(nama='Pak RT (aset 2D)', sheet='warga', indeks=0,
                      warna=dict(kulit='#d99a68', rambut='#1d1712',
                                 pakaian='#8a5a2b', celana='#2e2620',
                                 aksesori='#1d1712', outline='#241a12'),
                      model=dict(rambut='pendek', pakaian='kemeja',
                                 celana='panjang'),
                      torsoBawah=0.54, legAtas=0.535,
                      sb=('sb1', 0, 1),
                      belakang=dict(leher=0.185, bahu=0.235,
                                    pergelanganTangan=0.545,
                                    torsoBawah=0.575, legAtas=0.565,
                                    bahuFracDada=0.98,
                                    pergelanganTepi=0.035,
                                    lebarLenganAtas=0.105,
                                    lebarLenganBawah=0.07),
                      samping=dict(leher=0.185, bahu=0.215, siku=0.42,
                                   ujung=0.625, torsoBawah=0.575,
                                   legAtas=0.555, lebarAtas=0.062,
                                   lebarBawah=0.045)),
    'ibu-kampung-2d': dict(nama='Ibu Kampung (aset 2D)', sheet='warga',
                           indeks=1,
                           warna=dict(kulit='#e8b088', rambut='#d9b8b0',
                                      pakaian='#9a6a38', celana='#9a6a38',
                                      aksesori='#d9b8b0', outline='#241a12'),
                           model=dict(rambut='hijab', pakaian='kemeja',
                                      celana='rok'),
                           mulut=0.145, leher=0.21, bahu=0.215,
                           torsoBawah=0.52, legAtas=0.50,
                           legUpperBawah=0.925, legLowerAda=False,
                           lutut=0.86, pergelanganY=0.94, feetAtas=0.925,
                           lebarLenganAtas=0.14, leherSetengah=0.07,
                           sb=('sb1', 2, 3),
                           belakang=dict(leher=0.21, bahu=0.23,
                                         pergelanganTangan=0.53,
                                         legUpperBawah=0.905,
                                         feetAtas=0.905,
                                    bahuFracDada=0.98,
                                    pergelanganTepi=0.035,
                                    lebarLenganAtas=0.105,
                                    lebarLenganBawah=0.07),
                           samping=dict(leher=0.20, bahu=0.225, siku=0.50,
                                        ujung=0.61, legUpperBawah=0.90,
                                        feetAtas=0.90, armX=0.02,
                                        lebarAtas=0.055,
                                        lebarBawah=0.042,
                                        stubGeser=0.01)),
    'kakek-kampung-2d': dict(nama='Kakek Kampung (aset 2D)', sheet='warga',
                             indeks=2,
                             warna=dict(kulit='#d99a68', rambut='#e8e2d4',
                                        pakaian='#d8cbb2', celana='#8a6238',
                                        aksesori='#1d1712', outline='#241a12'),
                             model=dict(rambut='pendek', pakaian='kemeja',
                                        celana='panjang'),
                             torsoBawah=0.54, legAtas=0.535,
                             legUpperBawah=0.88, lutut=0.88,
                             pergelanganY=0.945, feetAtas=0.93,
                             sb=('sb1', 4, 5),
                             belakang=dict(leher=0.20, bahu=0.245,
                                           pergelanganTangan=0.56,
                                           torsoBawah=0.60, legAtas=0.59,
                                           legUpperBawah=0.905,
                                    bahuFracDada=0.98,
                                    pergelanganTepi=0.035,
                                    lebarLenganAtas=0.105,
                                    lebarLenganBawah=0.07),
                             samping=dict(leher=0.20, bahu=0.235, siku=0.43,
                                          ujung=0.635, torsoBawah=0.595,
                                          legAtas=0.585,
                                          legUpperBawah=0.895,
                                          lebarAtas=0.06,
                                          lebarBawah=0.045)),
    'bapak-ronda-2d': dict(nama='Bapak Ronda / Linmas (aset 2D)',
                           sheet='warga', indeks=3,
                           warna=dict(kulit='#c98d5f', rambut='#1d1712',
                                      pakaian='#5a7a4a', celana='#5a7a4a',
                                      aksesori='#3f5a34', outline='#1e2420'),
                           model=dict(rambut='topi', pakaian='kemeja',
                                      celana='panjang'),
                           torsoBawah=0.505, legAtas=0.50, lutut=0.715,
                           pergelanganY=0.86, feetAtas=0.845,
                           sb=('sb2', 0, 1),
                           belakang=dict(leher=0.19, bahu=0.225,
                                         pergelanganTangan=0.50,
                                         torsoBawah=0.465, legAtas=0.455,
                                         feetAtas=0.87,
                                    bahuFracDada=0.98,
                                    pergelanganTepi=0.035,
                                    lebarLenganAtas=0.105,
                                    lebarLenganBawah=0.07),
                           samping=dict(leher=0.18, bahu=0.21, siku=0.40,
                                        ujung=0.615, torsoBawah=0.50,
                                        legAtas=0.49, feetAtas=0.86,
                                        lebarAtas=0.062,
                                        lebarBawah=0.045)),
    'ojol-2d': dict(nama='Pemuda Ojol (aset 2D)', sheet='warga', indeks=4,
                    warna=dict(kulit='#e0a878', rambut='#1d1712',
                               pakaian='#22b84a', celana='#2e3a4a',
                               aksesori='#159a38', outline='#1e2420'),
                    model=dict(rambut='pendek', pakaian='jaket',
                               celana='panjang'),
                    pergelanganTangan=0.495, sikuFrac=0.42,
                    torsoBawah=0.52, legAtas=0.515, pergelanganY=0.92, feetAtas=0.905,
                    lebarLenganAtas=0.15, leherSetengah=0.042,
                    sb=('sb2', 2, 3),
                    belakang=dict(leher=0.19, bahu=0.235,
                                  pergelanganTangan=0.51,
                                  torsoBawah=0.535, legAtas=0.525,
                                    bahuFracDada=0.98,
                                    pergelanganTepi=0.035,
                                    lebarLenganAtas=0.105,
                                    lebarLenganBawah=0.07),
                    samping=dict(leher=0.185, bahu=0.225, siku=0.42,
                                 ujung=0.605, torsoBawah=0.545,
                                 legAtas=0.535, lebarAtas=0.065,
                                 lebarBawah=0.05)),
    'anak-kampung-2d': dict(nama='Anak Kampung (aset 2D)', sheet='warga',
                            indeks=5,
                            warna=dict(kulit='#eab086', rambut='#241a12',
                                       pakaian='#f2ead8', celana='#7a6a58',
                                       aksesori='#8a5a3a', outline='#241a12'),
                            model=dict(rambut='pendek', pakaian='kaos',
                                       celana='pendek', aksesori='ransel'),
                            mulut=0.155, leher=0.215, bahu=0.23,
                            pergelanganTangan=0.50, pinggul=0.545,
                            torsoBawah=0.555, legAtas=0.55,
                            legUpperBawah=0.685, lutut=0.71,
                            leherSetengah=0.042,
                            sb=('sb2', 4, 5),
                            belakang=dict(leher=0.24, bahu=0.285,
                                          pergelanganTangan=0.57,
                                          torsoBawah=0.56, legAtas=0.55,
                                          legUpperBawah=0.72,
                                    bahuFracDada=0.98,
                                    pergelanganTepi=0.035,
                                    lebarLenganAtas=0.105,
                                    lebarLenganBawah=0.07),
                            samping=dict(leher=0.23, bahu=0.27, siku=0.47,
                                         ujung=0.67, torsoBawah=0.575,
                                         legAtas=0.565,
                                         legUpperBawah=0.72,
                                         cxGeser=-0.036, armX=-0.015,
                                         lebarAtas=0.052,
                                         lebarBawah=0.04,
                                         leherSetengah=0.034,
                                         stubGeser=0.012)),
    'pemuda-kuning': dict(nama='Pemuda Kaos Kuning (aset 2D)', sheet='pemuda',
                          indeks=0,
                          warna=dict(kulit='#d99a68', rambut='#2b2118',
                                     pakaian='#d99a2b', celana='#33526e',
                                     aksesori='#3f5a4a', outline='#241a12'),
                          model=dict(rambut='pendek', pakaian='kaos',
                                     celana='pendek'),
                          pergelanganTangan=0.485, torsoBawah=0.51,
                          legAtas=0.505, legUpperBawah=0.715, lutut=0.735,
                          pergelanganY=0.935,
                          samping=dict(bahu=0.21, siku=0.365,
                                       ujung=0.565, lebarAtas=0.062,
                                       lebarBawah=0.048)),
}
BAWAAN = dict(mulut=0.132, leher=0.185, bahu=0.20, pergelanganTangan=0.47,
              sikuFrac=0.46, pinggul=0.52, torsoBawah=0.53, legAtas=0.50,
              legUpperBawah=None, legLowerAda=True, lutut=0.73,
              pergelanganY=0.925, feetAtas=None, lebarLenganAtas=0.15,
              lebarLenganBawah=0.085, leherSetengah=0.040)


def potong_badan(rgba, kotak, cfg, dir_parts, awalan, k):
    """Crop satu tampak badan utuh -> (bagian{...}, rig{...}, info).

    awalan '' untuk depan, 'samping-'/'belakang-' untuk varian arah.
    Koordinat kotak = bbox komponen di sheet.
    """
    x0, y0, x1, y1 = kotak
    h = y1 - y0
    alpha = np.asarray(rgba)[:, :, 3] > 40
    f = lambda frac: y0 + frac * h          # noqa: E731
    Y = lambda frac: (1 - frac) * T         # noqa: E731  satuan rig dari tanah
    # pusat badan dari run terlebar di dada
    runs = runs_baris(alpha, f(0.30))
    runs = [r for r in runs if r[0] < x1 and r[1] > x0]
    dada = max(runs, key=lambda r: r[1] - r[0])
    cx = (dada[0] + dada[1]) / 2
    setengah_dada = (dada[1] - dada[0]) / 2
    bagian, rig = {}, {}

    def simpan(nama_bagian, im, ukuran, pivot, anchor=None):
        berkas = awalan + nama_bagian + '.png'
        simpan_png(im, os.path.join(dir_parts, berkas))
        bagian[nama_bagian] = entri(
            'assets/characters/%s/parts/%s' % (cfg['id'], berkas),
            ukuran, pivot, anchor)

    def kotak_entri(nama_bagian, kotak_crop, pivot_px, anchor=None):
        im, (a, b, c, d) = crop_kotak(rgba, kotak_crop)
        ukuran = ((c - a) * k, (d - b) * k)
        pivot = ((pivot_px[0] - (a + c) / 2) * k,
                 ((b + d) / 2 - pivot_px[1]) * k)
        simpan(nama_bagian, im, ukuran, pivot, anchor)
        return im

    pinggul_y = Y(cfg['pinggul'])
    torso_y = pinggul_y + 0.02
    # ---- kepala (termasuk rambut/peci/kerudung + stub leher/kerah) ----
    # Crop memanjang 0.05h di bawah pivot leher, ditaper jadi kolom
    # leher/kerah tengah: overlap badan ini yang menutup celah saat
    # menengok/angguk/geleng (sebelumnya hanya 0.012h -> kepala copot).
    runs_kepala = [r for r in runs_baris(alpha, f(0.09))
                   if r[0] < x1 and r[1] > x0]
    kepala_run = max(runs_kepala, key=lambda r: r[1] - r[0])
    setengah_kepala = (kepala_run[1] - kepala_run[0]) / 2 + 0.012 * h
    kotak_kepala = (cx - setengah_kepala, y0, cx + setengah_kepala,
                    f(cfg['leher'] + 0.05))
    im_kepala, (ka, kb, kc, kd) = crop_kotak(rgba, kotak_kepala)
    im_kepala = taper_leher(
        im_kepala, cx - ka, f(cfg['leher'] + 0.008) - kb,
        cfg['leherSetengah'] * h, cfg['leherSetengah'] * 1.55 * h)
    simpan('head', im_kepala, ((kc - ka) * k, (kd - kb) * k),
           (0, ((kb + kd) / 2 - f(cfg['leher'])) * k))
    rig['neck'] = {'anchor': [0, r3(Y(cfg['leher']) - torso_y)]}
    rig['head'] = {'anchor': [0, 0]}
    # stub leher saja (untuk kepala ekspresi yang terpotong di dagu)
    stub_setengah = cfg['leherSetengah'] * 1.7 * h
    im_stub, (sa, sb_, sc, sd) = crop_kotak(
        rgba, (cx - stub_setengah, f(cfg['leher'] - 0.01),
               cx + stub_setengah, f(cfg['leher'] + 0.05)))
    im_stub = taper_leher(im_stub, cx - sa, f(cfg['leher'] + 0.008) - sb_,
                          cfg['leherSetengah'] * h,
                          cfg['leherSetengah'] * 1.55 * h)
    info_kepala = dict(lebar_px=kotak_kepala[2] - kotak_kepala[0],
                       tinggi_px=kotak_kepala[3] - kotak_kepala[1],
                       mulut_y=Y(cfg['mulut']), leher_y=Y(cfg['leher']),
                       stub=im_stub)

    # ---- lengan: segmen bahu->siku->ujung jari ----
    setengah_bbox = max(cx - x0, x1 - cx)
    lengan = {}
    for sisi, tanda in (('R', -1), ('L', 1)):  # L karakter = kanan penonton
        # titik bahu = sendi bahu di dalam lengan (bukan lereng bahu):
        # pivot di dalam isi potongan, lengan berputar menempel bahu
        bahu_y = cfg.get('bahuTitikY', cfg['bahu'] + 0.035)
        bahu = (cx + tanda * setengah_dada * cfg.get('bahuFracDada', 0.78),
                f(bahu_y))
        pergelangan = (cx + tanda * (setengah_bbox -
                                     cfg.get('pergelanganTepi', 0.055) * h),
                       f(cfg['pergelanganTangan']))
        # lengan atas A-pose hampir vertikal; yang diagonal lengan bawah.
        # Interpolasi bahu->pergelangan membuat garis segmen di luar
        # lengan dan isi crop bergeser dari pivot (lengan copot saat
        # diangkat), jadi siku hampir segaris vertikal dari bahu.
        siku = (bahu[0] + tanda * 0.025 * h,
                bahu[1] + (pergelangan[1] - bahu[1]) * cfg['sikuFrac'])
        arah = np.array(pergelangan) - np.array(siku)
        ujung = tuple(np.array(pergelangan) +
                      arah / np.hypot(*arah) * 0.058 * h)
        lengan[sisi] = (bahu, siku, pergelangan, ujung)
        # ekst_a besar = bola bahu/siku overlap, sendi tidak membuka
        # celah saat lengan diangkat/ditekuk
        lebar_atas = cfg['lebarLenganAtas'] * h
        geser_atas = -tanda * 0.03 * h
        im, panjang = crop_segmen(rgba, bahu, siku, lebar_atas,
                                  ekst_a=0.032 * h, ekst_b=0.015 * h,
                                  geser=geser_atas)
        im = taper_segmen(lebarkan_atas(ekstensi_atas(im), 0.018 * h),
                          lebar_atas / 2 - geser_atas, 0.48, 0.50)
        pivot_x = (pusat_isi_x(im) - im.width / 2) * k
        simpan('armUpper' + sisi, im,
               (lebar_atas * k, (panjang + 0.047 * h) * k),
               (pivot_x,
                ((panjang + 0.047 * h) / 2 - 0.032 * h) * k),
               anchor=(tanda * setengah_dada *
                       cfg.get('bahuFracDada', 0.78) * k +
                       pivot_x + geser_atas * k,
                       Y(bahu_y) - torso_y))
        lebar_bawah = cfg['lebarLenganBawah'] * h
        geser_bawah = -tanda * 0.02 * h
        im, panjang = crop_segmen(rgba, siku, ujung, lebar_bawah,
                                  ekst_a=0.025 * h, ekst_b=2,
                                  geser=geser_bawah)
        im = taper_segmen(im, lebar_bawah / 2 - geser_bawah, 0.50, 0.38)
        simpan('armLower' + sisi, im,
               (lebar_bawah * k, (panjang + 0.025 * h + 2) * k),
               ((pusat_isi_x(im) - im.width / 2) * k,
                ((panjang + 0.025 * h + 2) / 2 - 0.025 * h) * k))
        rig['armLower' + sisi] = {
            'anchor': [0, r3(-np.hypot(siku[0] - bahu[0],
                                       siku[1] - bahu[1]) * k)]}
        rig['hand' + sisi] = {
            'anchor': [0, r3(-np.hypot(pergelangan[0] - siku[0],
                                       pergelangan[1] - siku[1]) * k)]}

    # ---- badan (lengan dihapus dari crop supaya tidak dobel) ----
    kotak_torso = (cx - setengah_dada * 1.04, f(cfg['leher'] - 0.015),
                   cx + setengah_dada * 1.04, f(cfg['torsoBawah']))
    im_torso, (a, b, c, d) = crop_kotak(rgba, kotak_torso)
    # sisa dagu/leher statis di tengah atas torso dibuang (milik kepala)
    im_torso = hapus_dagu(im_torso, cx - a, f(cfg['bahu'] - 0.005) - b,
                          setengah_kepala * 0.92)
    for sisi in ('R', 'L'):
        bahu, siku, pergelangan, ujung = lengan[sisi]
        # hapus lengan mulai di bawah bahu + lebih sempit: tutup bahu
        # torso tetap ada di belakang lengan yang terangkat
        mulai = tuple(np.array(bahu) +
                      (np.array(siku) - np.array(bahu)) * 0.25)
        im_torso = tambal_segmen(
            im_torso, (mulai[0] - a, mulai[1] - b),
            (siku[0] - a, siku[1] - b), cfg['lebarLenganAtas'] * h * 0.7)
        im_torso = tambal_segmen(
            im_torso, (siku[0] - a, siku[1] - b),
            (ujung[0] - a, ujung[1] - b), cfg['lebarLenganBawah'] * h * 1.45)
    simpan('torso', im_torso, ((c - a) * k, (d - b) * k),
           (0, ((b + d) / 2 - f(cfg['pinggul'])) * k))

    # ---- kaki ----
    # baris paha di bawah selangkangan (belakang: hem lebih rendah,
    # celana masih satu run di 0.62)
    runs_paha = [r for r in runs_baris(
        alpha, f(min(0.70, max(0.66, cfg['legAtas'] + 0.10))))
        if r[0] < x1 and r[1] > x0]
    # dua run terdekat pusat = paha kiri/kanan (atau satu run sarung/dress)
    runs_paha.sort(key=lambda r: abs((r[0] + r[1]) / 2 - cx))
    paha = {}
    if len(runs_paha) >= 2 and abs((runs_paha[0][0] + runs_paha[0][1]) / 2 -
                                   (runs_paha[1][0] + runs_paha[1][1]) / 2) > 0.05 * h:
        for r in runs_paha[:2]:
            paha['L' if (r[0] + r[1]) / 2 > cx else 'R'] = r
    else:
        r = runs_paha[0]
        paha = {'R': (r[0], cx), 'L': (cx, r[1])}
    leg_upper_bawah = cfg['legUpperBawah'] or (cfg['lutut'] + 0.03)
    for sisi, tanda in (('R', -1), ('L', 1)):
        r = paha[sisi]
        pusat_kaki = (r[0] + r[1]) / 2
        # legUpper: clip di garis tengah supaya kaki sebelah tidak ikut
        xa = max(r[0] - 4, cx - 0.04 * h) if sisi == 'L' else r[0] - 4
        xb = min(r[1] + 4, cx + 0.04 * h) if sisi == 'R' else r[1] + 4
        # top naik 0.02h ke balik hem torso: pinggul tidak membuka
        # celah saat kaki melangkah
        kotak_entri('legUpper' + sisi,
                    (xa, f(cfg['legAtas'] - 0.02), xb, f(leg_upper_bawah)),
                    (pusat_kaki, f(cfg['pinggul'])),
                    anchor=(tanda * abs(pusat_kaki - cx) * k,
                            Y(cfg['pinggul']) - pinggul_y))
        if cfg['legLowerAda']:
            runs_betis = [rr for rr in runs_baris(
                alpha, f((leg_upper_bawah + cfg['pergelanganY']) / 2))
                if rr[0] < x1 and rr[1] > x0]
            betis = min(runs_betis,
                        key=lambda rr: abs((rr[0] + rr[1]) / 2 - pusat_kaki))
            xa = max(betis[0] - 4, cx - 0.02 * h) if sisi == 'L' else betis[0] - 4
            xb = min(betis[1] + 4, cx + 0.02 * h) if sisi == 'R' else betis[1] + 4
            # top naik melewati sendi lutut: lutut menekuk tanpa celah
            kotak_entri('legLower' + sisi,
                        (xa, f(min(leg_upper_bawah - 0.002,
                                   cfg['lutut'] - 0.025)), xb,
                         f(cfg['pergelanganY'] + 0.01)),
                        ((betis[0] + betis[1]) / 2, f(cfg['lutut'])))
        rig['legLower' + sisi] = {
            'anchor': [0, r3(-(Y(cfg['pinggul']) - Y(cfg['lutut'])))]}
        # sepatu/sandal
        feet_atas = cfg['feetAtas'] or (cfg['pergelanganY'] - 0.01)
        runs_kaki = [rr for rr in runs_baris(alpha, f(0.975))
                     if rr[0] < x1 and rr[1] > x0]
        kaki = min(runs_kaki,
                   key=lambda rr: abs((rr[0] + rr[1]) / 2 - pusat_kaki))
        kotak_entri('feet' + sisi,
                    (kaki[0] - 4, f(feet_atas - 0.015), kaki[1] + 4, y1),
                    (pusat_kaki, f(cfg['pergelanganY'])))
        rig['feet' + sisi] = {
            'anchor': [0, r3(-(Y(cfg['lutut']) - Y(cfg['pergelanganY'])))]}
    return bagian, rig, info_kepala, cx


def potong_samping(rgba, kotak, cfg, dir_parts, k):
    """Tampak samping: badan sempit, satu lengan tampak (dipakai dua
    sisi, sisi jauh di belakang), kaki dekat dipakai dua sisi. Profil
    di sheet menghadap kiri; disimpan ter-flip menghadap kanan, flip
    runtime yang menentukan arah jalan. Fraksi khusus samping ada di
    cfg['samping'] (siku/ujung jari/armX/cxGeser/lebar lengan) + override
    leher/bahu/torsoBawah/legAtas/legUpperBawah/feetAtas hasil ukur
    sheet; pinggul/lutut/pergelanganY tetap fraksi rig depan supaya
    sendi tidak bergeser saat ganti arah."""
    x0, y0, x1, y1 = kotak
    h = y1 - y0
    alpha = np.asarray(rgba)[:, :, 3] > 40
    f = lambda frac: y0 + frac * h          # noqa: E731
    Y = lambda frac: (1 - frac) * T         # noqa: E731
    runs = [r for r in runs_baris(alpha, f(0.30)) if r[0] < x1 and r[1] > x0]
    dada = max(runs, key=lambda r: r[1] - r[0])
    cx = (dada[0] + dada[1]) / 2 + cfg.get('cxGeser', 0) * h
    torso_y = Y(cfg['pinggul']) + 0.02
    bagian = {}

    def simpan(nama_bagian, im, ukuran, pivot, anchor=None):
        berkas = 'samping-' + nama_bagian + '.png'
        simpan_png(im.transpose(Image.FLIP_LEFT_RIGHT),
                   os.path.join(dir_parts, berkas))
        bagian[nama_bagian] = entri(
            'assets/characters/%s/parts/%s' % (cfg['id'], berkas),
            ukuran, (-pivot[0], pivot[1]), anchor)

    def kotak_entri(nama_bagian, kotak_crop, pivot_px, anchor=None):
        im, (a, b, c, d) = crop_kotak(rgba, kotak_crop)
        simpan(nama_bagian, im, ((c - a) * k, (d - b) * k),
               ((pivot_px[0] - (a + c) / 2) * k,
                ((b + d) / 2 - pivot_px[1]) * k), anchor)
        return im, (a, b, c, d)

    # kepala profil + stub leher taper (sama seperti depan/belakang)
    runs_kepala = [r for r in runs_baris(alpha, f(0.10))
                   if r[0] < x1 and r[1] > x0]
    kr = max(runs_kepala, key=lambda r: r[1] - r[0])
    im_kepala, (ka, kb, kc, kd) = crop_kotak(
        rgba, (kr[0] - 4, y0, kr[1] + 4, f(cfg['leher'] + 0.05)))
    im_kepala = taper_leher(
        im_kepala, cx + cfg.get('stubGeser', 0) * h - ka,
        f(cfg['leher'] + 0.008) - kb,
        cfg['leherSetengah'] * 1.1 * h, cfg['leherSetengah'] * 1.6 * h)
    simpan('head', im_kepala, ((kc - ka) * k, (kd - kb) * k),
           ((cx - (ka + kc) / 2) * k,
            ((kb + kd) / 2 - f(cfg['leher'])) * k))
    # lengan tampak: bahu sedikit ke belakang pusat badan (menghadap kiri)
    arm_x = cfg.get('armX', 0.012) * h
    bahu = (cx + arm_x, f(cfg['bahu']))
    siku = (cx + arm_x + 0.008 * h, f(cfg['siku']))
    ujung = (cx + arm_x + 0.004 * h, f(cfg['ujung']))
    lebar_atas = cfg.get('lebarAtas', 0.075) * h
    lebar_bawah = cfg.get('lebarBawah', 0.055) * h
    for sisi, tanda in (('L', 1), ('R', -1)):
        geser = 0.008 * h
        im, panjang = crop_segmen(rgba, bahu, siku, lebar_atas,
                                  ekst_a=0.032 * h, ekst_b=0.015 * h,
                                  geser=geser)
        im = taper_segmen(lebarkan_atas(ekstensi_atas(im), 0.014 * h),
                          lebar_atas / 2 - geser, 0.48, 0.50)
        simpan('armUpper' + sisi, im,
               (lebar_atas * k, (panjang + 0.047 * h) * k),
               (-geser * k, ((panjang + 0.047 * h) / 2 - 0.032 * h) * k),
               anchor=(tanda * 0.035, Y(cfg['bahu']) - torso_y))
        im, panjang = crop_segmen(rgba, siku, ujung, lebar_bawah,
                                  ekst_a=0.025 * h, ekst_b=2, geser=geser)
        im = taper_segmen(im, lebar_bawah / 2 - geser, 0.50, 0.38)
        simpan('armLower' + sisi, im,
               (lebar_bawah * k, (panjang + 0.025 * h + 2) * k),
               (-geser * k,
                ((panjang + 0.025 * h + 2) / 2 - 0.025 * h) * k))
    # badan profil (lengan + sisa dagu dihapus, tutup bahu dipertahankan)
    kotak_torso = (dada[0] - 0.02 * h, f(cfg['leher'] - 0.015),
                   dada[1] + 0.02 * h, f(cfg['torsoBawah']))
    im_torso, (a, b, c, d) = crop_kotak(rgba, kotak_torso)
    im_torso = hapus_dagu(im_torso, cx - a, f(cfg['bahu'] - 0.005) - b,
                          cfg['leherSetengah'] * 1.25 * h)
    mulai = tuple(np.array(bahu) + (np.array(siku) - np.array(bahu)) * 0.25)
    im_torso = tambal_segmen(im_torso, (mulai[0] - a, mulai[1] - b),
                             (ujung[0] - a, ujung[1] - b), lebar_bawah * 0.66)
    simpan('torso', im_torso, ((c - a) * k, (d - b) * k),
           ((cx - (a + c) / 2) * k, ((b + d) / 2 - f(cfg['pinggul'])) * k))
    # kaki dekat dipakai dua sisi
    leg_upper_bawah = cfg['legUpperBawah'] or (cfg['lutut'] + 0.03)
    y_paha = min(0.68, max(0.55, cfg['legAtas'] + 0.07))
    runs_paha = [r for r in runs_baris(alpha, f(y_paha))
                 if r[0] < x1 and r[1] > x0]
    paha = max(runs_paha, key=lambda r: r[1] - r[0])
    for sisi, tanda in (('L', 1), ('R', -1)):
        im, (a, b, c, d) = crop_kotak(
            rgba, (paha[0] - 3, f(cfg['legAtas'] - 0.02), paha[1] + 3,
                   f(leg_upper_bawah)))
        im = tambal_segmen(im, (siku[0] - a, siku[1] - b),
                           (ujung[0] - a, ujung[1] - b), lebar_bawah * 0.6)
        simpan('legUpper' + sisi, im, ((c - a) * k, (d - b) * k),
               ((cx - (a + c) / 2) * k,
                ((b + d) / 2 - f(cfg['pinggul'])) * k),
               anchor=(tanda * 0.04, 0))
        if cfg['legLowerAda']:
            runs_betis = [r for r in runs_baris(
                alpha, f((leg_upper_bawah + cfg['pergelanganY']) / 2))
                if r[0] < x1 and r[1] > x0]
            betis = max(runs_betis, key=lambda r: r[1] - r[0])
            kotak_entri('legLower' + sisi,
                        (betis[0] - 3,
                         f(min(leg_upper_bawah - 0.015,
                               cfg['lutut'] - 0.025)),
                         betis[1] + 3, f(cfg['pergelanganY'] + 0.01)),
                        (cx, f(cfg['lutut'])))
        feet_atas = cfg['feetAtas'] or (cfg['pergelanganY'] - 0.01)
        runs_kaki = [r for r in runs_baris(alpha, f(0.975))
                     if r[0] < x1 and r[1] > x0]
        kaki = max(runs_kaki, key=lambda r: r[1] - r[0])
        kotak_entri('feet' + sisi,
                    (kaki[0] - 3, f(feet_atas - 0.015), kaki[1] + 3, y1),
                    (cx, f(cfg['pergelanganY'])))
    return bagian


# ---------------------------------------------------------------- properti
# nama -> (sheet, indeks komponen besar di urutan baca, tinggi satuan,
#          slot, titik pegang [fx,fy], offset [x,y,z], putar rad)
# Indeks komponen dihitung dari daftar komponen area>2500 urut (baris, x);
# diverifikasi lewat manifest tercetak + screenshot.
PROPERTI = {
    'kentongan':   ('warga', 'kentongan', 0.62, 'tangan', [0.72, 0.16],
                    [0.04, -0.10, 0.10], -0.35),
    'senter':      ('warga', 'senter', 0.36, 'tangan', [0.30, 0.72],
                    [0.05, -0.06, 0.12], 0.5),
    'sapu':        ('warga', 'sapu', 1.30, 'tangan', [0.78, 0.10],
                    [0.10, -0.55, 0.08], 0.28),
    'ember':       ('warga', 'ember', 0.42, 'tangan', [0.5, 0.06],
                    [0.02, -0.30, 0.10], 0),
    'teko':        ('warga', 'teko', 0.40, 'tangan', [0.78, 0.30],
                    [0.10, -0.16, 0.12], 0),
    'cangkir':     ('warga', 'cangkir', 0.20, 'tangan', [0.72, 0.45],
                    [0.08, -0.08, 0.12], 0),
    'tas-pasar':   ('warga', 'tas-pasar', 0.55, 'tangan', [0.5, 0.05],
                    [0.02, -0.38, 0.08], 0),
    'payung':      ('warga', 'payung', 1.12, 'tangan', [0.62, 0.10],
                    [0.06, -0.30, 0.06], 0.12),
    'helm':        ('warga', 'helm', 0.50, 'kepala', [0.5, 0.92],
                    [0.10, 0.02, 0.15], 0),
    'topi-ronda':  ('warga', 'topi-ronda', 0.30, 'kepala', [0.5, 0.95],
                    [0, 0.27, 0.15], 0),
    'topi':        ('pemuda', 'topi', 0.34, 'kepala', [0.52, 0.95],
                    [0, 0.27, 0.15], 0),
    'helm-hijau':  ('pemuda', 'helm-hijau', 0.50, 'kepala', [0.5, 0.92],
                    [0.10, 0.02, 0.15], 0),
    'tas':         ('pemuda', 'tas', 0.60, 'punggung', [0.5, 0.5],
                    [0.10, 0.34, -0.10], 0),
    'jas-hujan':   ('pemuda', 'jas-hujan', 1.52, 'torso', [0.5, 0.5],
                    [0, 0.44, 0.055], 0),
    'sarung':      ('pemuda', 'sarung', 1.02, 'pinggul', [0.5, 0.5],
                    [0, -0.44, 0.08], 0),
    'peci':        ('pemuda', 'peci', 0.28, 'kepala', [0.5, 0.95],
                    [0, 0.29, 0.15], 0),
}
# kotak pencarian komponen properti/ekspresi (x,y) di sheet masing-masing
CARI = {
    'warga': {
        'kentongan': (200, 1300), 'senter': (300, 1350), 'sapu': (530, 1300),
        'ember': (640, 1350), 'teko': (860, 1330), 'cangkir': (980, 1360),
        'tas-pasar': (1160, 1320), 'payung': (1300, 1300),
        'helm': (1500, 1320), 'topi-ronda': (1660, 1320),
        'kepala-pak-rt-senang': (1910, 1300), 'kepala-ibu-kaget': (2120, 1300),
        'kepala-kakek-sedih': (2320, 1300), 'kepala-pemuda-marah': (2530, 1300),
    },
    'pemuda': {
        'topi': (1300, 890), 'helm-hijau': (1470, 900), 'tas': (1630, 990),
        'jas-hujan': (1820, 960), 'sarung': (2000, 1000), 'peci': (2110, 960),
        'kepala-senang': (1330, 400), 'kepala-sedih': (1570, 400),
        'kepala-kaget': (1820, 400), 'kepala-marah': (2060, 400),
    },
}


def cari_komponen(komps, titik):
    """Komponen yang memuat titik, atau terdekat dari titik."""
    for c in komps:
        if c[0] <= titik[0] <= c[2] and c[1] <= titik[1] <= c[3]:
            return c
    return min(komps, key=lambda c: (max(c[0] - titik[0], 0, titik[0] - c[2]) ** 2 +
                                     max(c[1] - titik[1], 0, titik[1] - c[3]) ** 2))


def main():
    sheet_pemuda = sys.argv[1] if len(sys.argv) > 1 else \
        os.path.expanduser('~/workspace/user/media_library/image/'
                           'Gemini_Generated_Image_vhpqc8vhpqc8vhpq.png')
    sheet_warga = sys.argv[2] if len(sys.argv) > 2 else \
        os.path.expanduser('~/workspace/user/media_library/image/'
                           'Gemini_Generated_Image_ivv5krivv5krivv5.jpg')
    sheet_sb1 = sys.argv[3] if len(sys.argv) > 3 else \
        os.path.join(AKAR, 'docs', 'aset', 'warga-samping-belakang-1.png')
    sheet_sb2 = sys.argv[4] if len(sys.argv) > 4 else \
        os.path.join(AKAR, 'docs', 'aset', 'warga-samping-belakang-2.png')
    lembar = {}
    for nama, path, jenis in (('pemuda', sheet_pemuda, 'abu'),
                              ('warga', sheet_warga, 'putih'),
                              ('sb1', sheet_sb1, 'putih'),
                              ('sb2', sheet_sb2, 'putih')):
        rgba = matte(path, jenis)
        komps, lab = komponen(rgba, min_area=2500)
        lembar[nama] = (rgba, komps, lab)
        print(nama, rgba.size, 'komponen besar:', len(komps))
        for c in komps:
            print('   x %d..%d y %d..%d area %d' % (c[0], c[2], c[1], c[3], c[4]))

    # karakter badan utuh = komponen terbesar per sheet (urutan x);
    # sheet samping/belakang hanya berisi 6 figur (anak lebih kecil)
    badan = {}
    for nama, (rgba, komps, lab) in lembar.items():
        ambang = 20000 if nama in ('sb1', 'sb2') else 50000
        besar = sorted([c for c in komps if c[4] > ambang],
                       key=lambda c: c[0])
        badan[nama] = besar
        print(nama, 'badan:', [(c[0], c[1], c[2], c[3]) for c in besar])

    preset = {}
    for cid, cfg0 in KONFIG.items():
        cfg = dict(BAWAAN)
        cfg.update(cfg0)
        cfg['id'] = cid
        rgba, komps, lab = lembar[cfg['sheet']]
        kotak = badan[cfg['sheet']][cfg['indeks']][:4]
        label = badan[cfg['sheet']][cfg['indeks']][5]
        bersih = hanya_komponen(rgba, lab, label)
        h = kotak[3] - kotak[1]
        k = T / h
        dir_char = os.path.join(DIR_KARAKTER, cid)
        dir_parts = os.path.join(dir_char, 'parts')
        bagian, rig, info_kepala, cx = potong_badan(
            bersih, kotak, cfg, dir_parts, '', k)
        # thumbnail badan utuh
        thumb, _ = crop_kotak(bersih, kotak)
        simpan_png(thumb, os.path.join(dir_char, 'thumbnail.png'), maks=512)
        # varian samping + belakang asli: pemuda dari turnaround-nya,
        # 6 warga dari sheet sb1/sb2. Skala per varian T/tinggi figur
        # supaya tinggi total sama dengan tampak depan.
        if cid == 'pemuda-kuning':
            sumber_varian = [('belakang', 'pemuda', 2, {}),
                             ('samping', 'pemuda', 1, cfg.get('samping', {}))]
        else:
            sheet_sb, idx_samping, idx_belakang = cfg['sb']
            sumber_varian = [
                ('belakang', sheet_sb, idx_belakang,
                 cfg.get('belakang', {})),
                ('samping', sheet_sb, idx_samping, cfg.get('samping', {}))]
        for arah, sheet_v, indeks_v, override in sumber_varian:
            rgba_v, _, lab_v = lembar[sheet_v]
            comp_v = badan[sheet_v][indeks_v]
            kotak_v = comp_v[:4]
            bersih_v = hanya_komponen(rgba_v, lab_v, comp_v[5])
            cfg_v = dict(cfg)
            cfg_v.update(override)
            k_v = T / (kotak_v[3] - kotak_v[1])
            if arah == 'belakang':
                bv, _, _, _ = potong_badan(bersih_v, kotak_v, cfg_v,
                                           dir_parts, 'belakang-', k_v)
            else:
                bv = potong_samping(bersih_v, kotak_v, cfg_v, dir_parts, k_v)
            for nama_bagian, e in bv.items():
                if nama_bagian in bagian:
                    bagian[nama_bagian][arah] = e
        # ekspresi kepala dari potongan user
        ekspresi = {}
        peta_ekspresi = {
            'pemuda-kuning': [('happy', 'pemuda', 'kepala-senang'),
                              ('sad', 'pemuda', 'kepala-sedih'),
                              ('surprised', 'pemuda', 'kepala-kaget'),
                              ('angry', 'pemuda', 'kepala-marah')],
            'pak-rt-2d': [('happy', 'warga', 'kepala-pak-rt-senang')],
            'ibu-kampung-2d': [('surprised', 'warga', 'kepala-ibu-kaget')],
            'kakek-kampung-2d': [('sad', 'warga', 'kepala-kakek-sedih')],
            'ojol-2d': [('angry', 'warga', 'kepala-pemuda-marah')],
        }.get(cid, [])
        for nama_eks, sheet, kunci in peta_ekspresi:
            rgba_s, komps_s, lab_s = lembar[sheet]
            comp = cari_komponen(komps_s, CARI[sheet][kunci])
            kepala = hanya_komponen(rgba_s, lab_s, comp[5])
            im, (a, b, c, d) = crop_kotak(kepala, comp[:4])
            # skala wajah: tinggi ekspresi = kepala badan tanpa stub;
            # stub leher dari potongan depan ditempel di bawah dagu
            # (kepala ekspresi warga terpotong di dagu di sheet) supaya
            # overlap kerah sama seperti kepala netral
            tinggi_wajah_u = (cfg['leher'] + 0.012) * T
            lebar_u = tinggi_wajah_u * (c - a) / (d - b)
            px_per_u = (d - b) / tinggi_wajah_u
            stub = info_kepala['stub']
            stub_w = max(2, round(cfg['leherSetengah'] * 2 * 1.7 * T
                                  * px_per_u))
            stub_h = max(2, round(0.06 * T * px_per_u))
            kanvas = Image.new('RGBA', (c - a, (d - b) +
                                        round(0.038 * T * px_per_u)),
                               (0, 0, 0, 0))
            kanvas.paste(stub.resize((stub_w, stub_h), Image.LANCZOS),
                         ((c - a - stub_w) // 2, kanvas.height - stub_h),
                         stub.resize((stub_w, stub_h), Image.LANCZOS))
            kanvas.paste(im, (0, 0), im)
            berkas = 'head-%s.png' % nama_eks
            simpan_png(kanvas, os.path.join(dir_parts, berkas))
            tinggi_u = tinggi_wajah_u + 0.038 * T
            ekspresi[nama_eks] = entri(
                'assets/characters/%s/parts/%s' % (cid, berkas),
                (lebar_u, tinggi_u), (0, 0.05 * T - tinggi_u / 2))
        # mulut lip-sync overlay: anchor di mulut gambar asli
        rig['mouth'] = {'anchor': [0, r3(info_kepala['mulut_y'] -
                                         info_kepala['leher_y'])],
                        'ukuran': [0.17, 0.11]}
        pinggul_y = (1 - cfg['pinggul']) * T
        data = {
            'versi': 1, 'id': cid, 'nama': cfg['nama'],
            'proporsi': {'kepala': 1, 'lebarBadan': 1, 'panjangLengan': 1,
                         'panjangKaki': r3((pinggul_y - 0.18) / 1.06)},
            'warna': cfg['warna'],
            'outline': {'tebal': 3.2, 'warna': cfg['warna']['outline']},
            'model': {**dict(mata='oval', alis='lengkung', mulut='kecil',
                             aksesori='tidak-ada'), **cfg['model']},
            'ekspresiBawaan': 'netral', 'rig': rig, 'asetSVG': {},
            'asetGambar': bagian, 'sembunyikanTanpaGambar': True,
            'thumbnail': 'assets/characters/%s/thumbnail.png' % cid,
        }
        if ekspresi:
            data['asetGambarEkspresi'] = ekspresi
        with open(os.path.join(dir_char, 'character.json'), 'w') as fh:
            json.dump(data, fh, indent=1, ensure_ascii=False)
        preset[cid] = data
        print(cid, 'bagian:', ', '.join(sorted(bagian)),
              '| ekspresi:', ', '.join(ekspresi) or '-')

    # ---- properti potongan ----
    dir_prop = os.path.join(DIR_KARAKTER, '_properti')
    registri = {}
    for nama, (sheet, kunci, tinggi_u, slot, titik, offset, putar) \
            in PROPERTI.items():
        rgba, komps, lab = lembar[sheet]
        comp = cari_komponen(komps, CARI[sheet][kunci])
        bersih = hanya_komponen(rgba, lab, comp[5])
        if nama in ('teko', 'cangkir'):
            # gagang teko tumpang tindih cangkir: teko utuh minus badan
            # cangkir, cangkir dipotong di bawah gagang
            arr = np.asarray(bersih).copy()
            if nama == 'teko':
                arr[1328:, 948:, 3] = 0
                kotak = comp[:4]
            else:
                kotak = (948, 1328, comp[2], comp[3])
            bersih = Image.fromarray(arr)
        else:
            kotak = comp[:4]
        im, (a, b, c, d) = crop_kotak(bersih, kotak)
        # trim alpha kosong
        bbox = im.getbbox()
        if bbox:
            im = im.crop(bbox)
            a, b = a + bbox[0], b + bbox[1]
            c, d = a + im.size[0], b + im.size[1]
        simpan_png(im, os.path.join(dir_prop, nama + '.png'))
        lebar_u = tinggi_u * (c - a) / (d - b)
        registri[nama] = {
            'src': 'assets/characters/_properti/%s.png' % nama,
            'ukuran': [r3(lebar_u), tinggi_u], 'slot': slot,
            'titik': titik, 'offset': offset, 'putar': putar}
        print('properti', nama, im.size, '->', registri[nama]['ukuran'], slot)

    # ---- bangkitkan blok PRESET + registri GAMBAR ----
    def ganti_blok(path, mulai, selesai, isi):
        s = open(path).read()
        i = s.index(mulai) + len(mulai)
        j = s.index(selesai)
        s = s[:i] + '\n' + isi + '\n    ' + s[j:]
        open(path, 'w').write(s)

    baris = []
    for cid, data in preset.items():
        baris.append('    %s: %s,' % (json.dumps(cid),
                                      json.dumps(data, ensure_ascii=False)))
    ganti_blok(os.path.join(AKAR, 'ui', 'modul', 'karakter2d.js'),
               '/* MULAI PRESET ASET GAMBAR (dibangkitkan scripts/potong-aset2d.py) */',
               '/* SELESAI PRESET ASET GAMBAR */', '\n'.join(baris))
    ganti_blok(os.path.join(AKAR, 'ui', 'modul', 'properti.js'),
               '/* MULAI REGISTRI GAMBAR (dibangkitkan scripts/potong-aset2d.py) */',
               '/* SELESAI REGISTRI GAMBAR */',
               '  const GAMBAR = %s;' % json.dumps(registri,
                                                   ensure_ascii=False))
    # hapus definisi GAMBAR kosong bawaan penanda bila dobel
    p = os.path.join(AKAR, 'ui', 'modul', 'properti.js')
    s = open(p).read().replace('  const GAMBAR = {};\n', '', 1)
    open(p, 'w').write(s)
    print('selesai: %d preset, %d properti' % (len(preset), len(registri)))


if __name__ == '__main__':
    main()
