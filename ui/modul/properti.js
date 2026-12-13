/*
 * Properti tangan sederhana untuk Maker Animasi: cangkir, sapu, HP, buku,
 * plus properti potongan gambar user (kentongan, senter, sapu, ember,
 * teko, cangkir, tas-pasar, payung, helm, topi, topi-ronda, helm-hijau,
 * tas, jas-hujan, sarung, peci) sebagai plane PNG transparan dengan slot
 * tangan/kepala/torso/pinggul/punggung — dipakai karakter 2D lewat
 * Properti.buat(nama, {gambar:true}); tanpa opsi itu properti 3D primitif
 * lama yang dipakai (karakter blok/stickman tidak berubah).
 * bola, kentongan, motor, sepeda, gerobak, dll. Geometri primitif Three.js,
 * warna solid vivid. Muncul otomatis mengikuti gesture (lihat
 * Gesture.PROPERTI_GESTURE) atau diatur field "properti" di naskah.
 *
 * Pakai: const p = Properti.buat('sapu'); tangan.add(p);
 * Kendaraan (motor/sepeda/gerobak) ditempel ke grup karakter, bukan tangan.
 */
(function (global) {
  'use strict';
  if (!global.THREE) throw new Error('Properti butuh THREE dimuat lebih dulu');
  const THREE = global.THREE;
  const KENDARAAN = ['motor', 'sepeda', 'gerobak'];

  const matCache = new Map();
  const M = c => {
    if (!matCache.has(c)) matCache.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: .8, metalness: 0 }));
    return matCache.get(c);
  };
  function kotak(g, w, h, d, c, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(c));
    m.position.set(x || 0, y || 0, z || 0);
    m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.castShadow = true; g.add(m); return m;
  }
  function silinder(g, r1, r2, h, c, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, 14), M(c));
    m.position.set(x || 0, y || 0, z || 0);
    m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.castShadow = true; g.add(m); return m;
  }
  function bola(g, r, c, x, y, z) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), M(c));
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true; g.add(m); return m;
  }
  function roda(g, r, x, y, z) {
    const ban = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.22, 10, 22), M(0x22262b));
    ban.position.set(x, y, z); ban.rotation.y = Math.PI / 2; ban.castShadow = true; g.add(ban);
    silinder(g, r * 0.32, r * 0.32, 0.07, 0xb8c0c8, x, y, z, 0, 0, Math.PI / 2);
  }

  const PEMBUAT = {
    'cangkir': g => {
      silinder(g, .085, .065, .13, 0xf6efe4, 0, -.05, .1);
      silinder(g, .075, .075, .02, 0x6b4226, 0, .01, .1);
      const gagang = new THREE.Mesh(new THREE.TorusGeometry(.055, .016, 8, 16, Math.PI), M(0xf6efe4));
      gagang.position.set(.1, -.05, .1); gagang.rotation.z = -Math.PI / 2; g.add(gagang);
    },
    'piring': g => {
      silinder(g, .19, .13, .035, 0xf6efe4, 0, -.04, .16);
      bola(g, .11, 0xf6efe4, 0, -.01, .16).scale.y = .45;
      bola(g, .07, 0xe8a33d, .05, .03, .14).scale.y = .5;
      bola(g, .055, 0x7fbf3f, -.07, .03, .2).scale.y = .5;
      kotak(g, .025, .025, .3, 0xb8c0c8, .13, .02, .16, .5); // sendok
    },
    'sapu': g => {
      silinder(g, .028, .028, 1.5, 0xa9743f, 0, -.55, .12, .35);
      const ijuk = silinder(g, .05, .17, .42, 0xd9b45b, 0, -1.42, .38, .35);
      ijuk.scale.z = .45;
      silinder(g, .062, .062, .09, 0xe4572e, 0, -1.18, .31, .35);
    },
    'pel': g => {
      silinder(g, .028, .028, 1.5, 0x3a7bd5, 0, -.55, .12, .35);
      for (let i = -2; i <= 2; i++)
        silinder(g, .035, .05, .4, 0xe8e2d4, i * .07, -1.42, .38 + Math.abs(i) * .015, .35 + i * .12, 0, i * .16);
      silinder(g, .07, .07, .1, 0x2ea36b, 0, -1.2, .31, .35);
    },
    'ember': g => {
      silinder(g, .21, .16, .34, 0xe4572e, 0, -.28, .14);
      silinder(g, .19, .19, .03, 0x7fc4e8, 0, -.13, .14);
      const gagang = new THREE.Mesh(new THREE.TorusGeometry(.2, .018, 8, 20, Math.PI), M(0x8a8f96));
      gagang.position.set(0, -.12, .14); g.add(gagang);
    },
    'wajan': g => {
      silinder(g, .24, .17, .09, 0x2b2f36, 0, -.06, .3);
      silinder(g, .21, .21, .025, 0xe8a33d, 0, -.02, .3);
      kotak(g, .05, .035, .34, 0x2b2f36, 0, -.04, .02);
    },
    'kardus': g => {
      kotak(g, .62, .5, .5, 0xc08b4e, 0, -.12, .34);
      kotak(g, .64, .06, .52, 0xa9743f, 0, .14, .34);
      kotak(g, .1, .52, .52, 0xe8dcc4, 0, -.12, .34);
    },
    'hp': g => {
      kotak(g, .17, .34, .035, 0x22262b, 0, -.08, .12, -.35);
      kotak(g, .145, .3, .012, 0x9fd8f0, 0, -.075, .145, -.35);
    },
    'buku': g => {
      kotak(g, .36, .46, .05, 0xe4572e, -.16, -.14, .2, -.5, .35);
      kotak(g, .36, .46, .05, 0xf6efe4, .16, -.14, .2, -.5, -.35);
      kotak(g, .05, .46, .06, 0xb03a1e, 0, -.16, .17, -.5);
    },
    'pensil': g => {
      silinder(g, .022, .022, .34, 0xffb02e, 0, -.06, .14, 1.1, 0, .3);
      silinder(g, .001, .022, .07, 0xf6d9b8, .05, -.16, .27, 1.1, 0, .3);
    },
    'uang': g => {
      for (let i = 0; i < 3; i++)
        kotak(g, .3, .15, .012, i % 2 ? 0x7fbf3f : 0x9fd66e, (i - 1) * .035, -.05 + i * .02, .16, -.6, (i - 1) * .22);
    },
    'timbangan': g => {
      silinder(g, .02, .02, .42, 0x8a8f96, 0, -.18, .16);
      kotak(g, .52, .035, .035, 0x8a8f96, 0, .04, .16, 0, 0, .1);
      silinder(g, .13, .08, .05, 0xd9b45b, -.25, -.1, .16);
      silinder(g, .13, .08, .05, 0xd9b45b, .26, -.05, .16);
      bola(g, .055, 0xe4572e, -.28, -.04, .14); bola(g, .055, 0xe4572e, -.2, -.04, .2);
    },
    'pisau': g => {
      kotak(g, .045, .09, .34, 0xc9d2da, 0, -.1, .3, .25);
      kotak(g, .055, .07, .18, 0x6b4226, 0, -.03, .08, .25);
    },
    'kain': g => {
      kotak(g, .44, .34, .04, 0xe94f9b, 0, -.16, .2, -.45);
      kotak(g, .44, .08, .045, 0xffd23f, 0, -.05, .23, -.45);
      silinder(g, .012, .012, .2, 0xc9d2da, .14, -.02, .26, 1.2, 0, .4);
    },
    'gembor': g => {
      silinder(g, .17, .14, .3, 0x2ea36b, 0, -.22, .12);
      silinder(g, .035, .06, .42, 0x2ea36b, .2, -.3, .3, 1.0, 0, -.7);
      silinder(g, .09, .09, .05, 0x1f7a4d, .36, -.44, .44, 1.0, 0, -.7);
      const gagang = new THREE.Mesh(new THREE.TorusGeometry(.14, .02, 8, 18, Math.PI), M(0x1f7a4d));
      gagang.position.set(0, -.08, .12); g.add(gagang);
    },
    'mangkuk-pakan': g => {
      silinder(g, .19, .11, .11, 0x3a7bd5, 0, -.06, .18);
      bola(g, .15, 0xf0d9a8, 0, -.01, .18).scale.y = .4;
    },
    'kentongan': g => {
      silinder(g, .07, .085, .55, 0xa9743f, 0, -.3, .1, .15);
      silinder(g, .02, .02, .3, 0x6b4226, .12, -.12, .16, 1.0, 0, -.5);
    },
    'payung': g => {
      silinder(g, .022, .022, 1.05, 0x3a3f47, 0, .42, .05);
      const kanopi = silinder(g, .06, .78, .3, 0xe94f64, 0, .92, .05);
      kanopi.material = M(0xe94f64);
      bola(g, .045, 0xffd23f, 0, 1.1, .05);
    },
    'tas': g => {
      kotak(g, .42, .5, .18, 0x7a4a21, 0, -.42, .05);
      kotak(g, .44, .12, .2, 0x5e3a18, 0, -.2, .05);
      const gagang = new THREE.Mesh(new THREE.TorusGeometry(.14, .025, 8, 18, Math.PI), M(0x5e3a18));
      gagang.position.set(0, -.17, .05); g.add(gagang);
    },
    'senter': g => {
      silinder(g, .055, .065, .3, 0xffb02e, 0, -.05, .18, Math.PI / 2.4);
      silinder(g, .075, .06, .09, 0x2b2f36, 0, -.14, .32, Math.PI / 2.4);
      const sinar = silinder(g, .3, .08, .8, 0xfff2b0, 0, -.38, .72, Math.PI / 2.4);
      sinar.material = new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: .28, depthWrite: false });
      sinar.castShadow = false;
    },
    'bola': g => {
      bola(g, .24, 0xf6efe4, 0, -.16, .22);
      bola(g, .245, 0x22262b, .1, -.08, .36).scale.set(.55, .55, .3);
      bola(g, .245, 0x22262b, -.14, -.24, .34).scale.set(.5, .5, .3);
    },
    'motor': g => {
      roda(g, .3, 0, .3, .72); roda(g, .3, 0, .3, -.62);
      kotak(g, .34, .42, 1.15, 0x2ea36b, 0, .62, .02, -.06);          // bodi
      kotak(g, .4, .14, .78, 0x22262b, 0, .92, -.18);                  // jok
      kotak(g, .36, .5, .16, 0x2ea36b, 0, .78, .58, -.35);             // tameng depan
      silinder(g, .035, .035, .72, 0x3a3f47, 0, 1.12, .5, 0, 0, Math.PI / 2); // stang
      bola(g, .11, 0xfff2b0, 0, .92, .68).scale.set(1, .85, .5);       // lampu
      kotak(g, .3, .3, .4, 0x3a3f47, 0, .38, -.05);                    // mesin
      kotak(g, .46, .4, .46, 0xffb02e, 0, 1.18, -.72);                 // boks ojol
    },
    'sepeda': g => {
      roda(g, .42, 0, .42, .62); roda(g, .42, 0, .42, -.62);
      silinder(g, .035, .035, 1.15, 0xe4572e, 0, .72, 0, Math.PI / 2.25);
      silinder(g, .035, .035, .95, 0xe4572e, 0, .78, -.28, Math.PI / 3.2);
      silinder(g, .03, .03, .62, 0x3a3f47, 0, .72, .52, .25);
      kotak(g, .3, .08, .42, 0x6b4226, 0, 1.08, -.34);                 // sadel
      silinder(g, .03, .03, .62, 0x3a3f47, 0, 1.16, .46, 0, 0, Math.PI / 2);
      kotak(g, .44, .3, .36, 0xc08b4e, 0, .86, .72);                   // keranjang
    },
    'gerobak': g => {
      kotak(g, 1.05, .72, .8, 0x2ea36b, 0, .78, .95);
      kotak(g, 1.12, .08, .86, 0x1f7a4d, 0, 1.18, .95);
      kotak(g, .9, .4, .06, 0x9fd8f0, 0, .92, .53);                   // kaca etalase
      roda(g, .3, -.48, .3, 1.0); roda(g, .3, .48, .3, 1.0);
      silinder(g, .03, .03, .85, 0x6b4226, -.42, .72, .3, Math.PI / 2.3);
      silinder(g, .03, .03, .85, 0x6b4226, .42, .72, .3, Math.PI / 2.3);
      bola(g, .09, 0xfff2b0, -.3, 1.32, .95); bola(g, .09, 0xfff2b0, .3, 1.32, .95);
    },
  };

  /* MULAI REGISTRI GAMBAR (dibangkitkan scripts/potong-aset2d.py) */
  const GAMBAR = {"kentongan": {"src": "assets/characters/_properti/kentongan.png", "ukuran": [0.502, 0.62], "slot": "tangan", "titik": [0.72, 0.16], "offset": [0.04, -0.1, 0.1], "putar": -0.35}, "senter": {"src": "assets/characters/_properti/senter.png", "ukuran": [0.352, 0.36], "slot": "tangan", "titik": [0.3, 0.72], "offset": [0.05, -0.06, 0.12], "putar": 0.5}, "sapu": {"src": "assets/characters/_properti/sapu.png", "ukuran": [0.989, 1.3], "slot": "tangan", "titik": [0.78, 0.1], "offset": [0.1, -0.55, 0.08], "putar": 0.28}, "ember": {"src": "assets/characters/_properti/ember.png", "ukuran": [0.41, 0.42], "slot": "tangan", "titik": [0.5, 0.06], "offset": [0.02, -0.3, 0.1], "putar": 0}, "teko": {"src": "assets/characters/_properti/teko.png", "ukuran": [0.422, 0.4], "slot": "tangan", "titik": [0.78, 0.3], "offset": [0.1, -0.16, 0.12], "putar": 0}, "cangkir": {"src": "assets/characters/_properti/cangkir.png", "ukuran": [0.171, 0.2], "slot": "tangan", "titik": [0.72, 0.45], "offset": [0.08, -0.08, 0.12], "putar": 0}, "tas-pasar": {"src": "assets/characters/_properti/tas-pasar.png", "ukuran": [0.427, 0.55], "slot": "tangan", "titik": [0.5, 0.05], "offset": [0.02, -0.38, 0.08], "putar": 0}, "payung": {"src": "assets/characters/_properti/payung.png", "ukuran": [0.528, 1.12], "slot": "tangan", "titik": [0.62, 0.1], "offset": [0.06, -0.3, 0.06], "putar": 0.12}, "helm": {"src": "assets/characters/_properti/helm.png", "ukuran": [0.49, 0.5], "slot": "kepala", "titik": [0.5, 0.92], "offset": [0.1, 0.02, 0.15], "putar": 0}, "topi-ronda": {"src": "assets/characters/_properti/topi-ronda.png", "ukuran": [0.463, 0.3], "slot": "kepala", "titik": [0.5, 0.95], "offset": [0, 0.27, 0.15], "putar": 0}, "topi": {"src": "assets/characters/_properti/topi.png", "ukuran": [0.512, 0.34], "slot": "kepala", "titik": [0.52, 0.95], "offset": [0, 0.27, 0.15], "putar": 0}, "helm-hijau": {"src": "assets/characters/_properti/helm-hijau.png", "ukuran": [0.477, 0.5], "slot": "kepala", "titik": [0.5, 0.92], "offset": [0.1, 0.02, 0.15], "putar": 0}, "tas": {"src": "assets/characters/_properti/tas.png", "ukuran": [0.444, 0.6], "slot": "punggung", "titik": [0.5, 0.5], "offset": [0.1, 0.34, -0.1], "putar": 0}, "jas-hujan": {"src": "assets/characters/_properti/jas-hujan.png", "ukuran": [0.796, 1.52], "slot": "torso", "titik": [0.5, 0.5], "offset": [0, 0.44, 0.055], "putar": 0}, "sarung": {"src": "assets/characters/_properti/sarung.png", "ukuran": [0.485, 1.02], "slot": "pinggul", "titik": [0.5, 0.5], "offset": [0, -0.44, 0.08], "putar": 0}, "peci": {"src": "assets/characters/_properti/peci.png", "ukuran": [0.366, 0.28], "slot": "kepala", "titik": [0.5, 0.95], "offset": [0, 0.29, 0.15], "putar": 0}};
    /* SELESAI REGISTRI GAMBAR */
  // ---- properti gambar potongan user (plane PNG transparan) ----
  const cacheGambar = new Map();
  function teksturGambar(src) {
    if (cacheGambar.has(src)) return cacheGambar.get(src);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const tekstur = new THREE.CanvasTexture(canvas);
    if (THREE.sRGBEncoding) tekstur.encoding = THREE.sRGBEncoding;
    tekstur.minFilter = THREE.LinearMipmapLinearFilter;
    tekstur.magFilter = THREE.LinearFilter;
    tekstur.anisotropy = 4;
    const img = new Image();
    img.onload = () => {
      canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
      ctx.drawImage(img, 0, 0);
      tekstur.needsUpdate = true;
    };
    img.src = src;
    cacheGambar.set(src, tekstur);
    return tekstur;
  }
  function buatGambar(nama) {
    const def = GAMBAR[nama];
    if (!def || typeof document === 'undefined') return null;
    const g = new THREE.Group();
    g.name = 'properti-gambar-' + nama;
    const w = def.ukuran[0], h = def.ukuran[1];
    const geo = new THREE.PlaneGeometry(w, h);
    // titik pegang (fraksi dari kiri-atas gambar) jadi titik asal grup
    geo.translate(-(def.titik[0] - 0.5) * w, (def.titik[1] - 0.5) * h, 0);
    const tekstur = teksturGambar(def.src);
    const bahan = new THREE.MeshLambertMaterial({
      map: tekstur, emissiveMap: tekstur,
      emissive: new THREE.Color(0x666666),
      transparent: false, alphaTest: 0.45, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, bahan);
    mesh.castShadow = true;
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking, alphaTest: 0.45, map: tekstur,
    });
    mesh.position.set(def.offset[0], def.offset[1], def.offset[2]);
    mesh.rotation.z = def.putar || 0;
    mesh.renderOrder = def.slot === 'punggung' ? 3
      : def.slot === 'tangan' ? 14 : 16;
    g.add(mesh);
    return g;
  }
  const SLOT = {};
  for (const nama of Object.keys(GAMBAR)) SLOT[nama] = GAMBAR[nama].slot;

  function buat(nama, opsi) {
    if (opsi && opsi.gambar && GAMBAR[nama]) return buatGambar(nama);
    const fn = PEMBUAT[nama];
    if (fn) {
      const g = new THREE.Group();
      g.name = 'properti-' + nama;
      fn(g);
      return g;
    }
    return buatGambar(nama); // nama khusus gambar (teko, peci, dst)
  }

  global.Properti = { buat, buatGambar, GAMBAR, SLOT, KENDARAAN,
    DAFTAR: [...new Set([...Object.keys(PEMBUAT), ...Object.keys(GAMBAR)])] };
})(typeof window !== 'undefined' ? window : globalThis);
