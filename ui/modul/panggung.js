/*
 * Panggung latar untuk naskah animasi: jalan kampung + gang, pos ronda,
 * warung kopi, dalam rumah lokal, mushola kecil, bengkel tambal ban,
 * minimarket, lapangan desa, puskesmas, balai desa.
 * Gaya Kota Nyata (semi-natural), karakter blok skin lokal Indonesia,
 * varian waktu siang/sore/malam, titik kamera sinematik per panggung.
 *
 * Pakai:
 *   <script src="panggung.js"></script>  (butuh THREE, GLTFLoader, Blokman)
 *   const p = Panggung.bangun(scene, 'pos-ronda');
 *   p.setWaktu('malam'); p.update(dt);
 *   camera.position.copy(p.kameraTitik.mata.posisi);
 *   camera.lookAt(p.kameraTitik.mata.target);
 * Nama panggung: lihat Panggung.DAFTAR.
 */
(function (global) {
  'use strict';
  const THREE = global.THREE;
  if (!THREE) throw new Error('Panggung butuh THREE dimuat lebih dulu');

  // ---------- util ----------
  let biji = 7;
  function acak() { biji = (biji * 16807) % 2147483647; return (biji - 1) / 2147483646; }
  function pilih(arr) { return arr[Math.floor(acak() * arr.length)]; }

  const cacheTex = new Map();
  function teksturNoise(dasar, bintik, ulang, ukuran) {
    const kunci = dasar + bintik.join() + ulang;
    if (cacheTex.has(kunci)) return cacheTex.get(kunci);
    const s = ukuran || 256;
    const c = document.createElement('canvas'); c.width = c.height = s;
    const g = c.getContext('2d');
    g.fillStyle = dasar; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 7000; i++) {
      g.fillStyle = bintik[Math.floor(Math.random() * bintik.length)];
      g.globalAlpha = .08 + Math.random() * .22;
      g.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2.5, 1 + Math.random() * 2.5);
    }
    // bercak belang besar halus (bahan tidak mulus plastik)
    for (let i = 0; i < 26; i++) {
      g.fillStyle = bintik[Math.floor(Math.random() * bintik.length)];
      g.globalAlpha = .05 + Math.random() * .07;
      g.beginPath();
      g.ellipse(Math.random() * s, Math.random() * s, 18 + Math.random() * 46, 12 + Math.random() * 30, Math.random() * 3, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(ulang || 4, ulang || 4);
    t.encoding = THREE.sRGBEncoding;
    cacheTex.set(kunci, t);
    return t;
  }
  function teksturGenteng(warna, gelap) {
    const kunci = 'genteng' + warna;
    if (cacheTex.has(kunci)) return cacheTex.get(kunci);
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = warna; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      g.fillStyle = (x + y) % 2 ? gelap : warna;
      g.globalAlpha = .55;
      g.beginPath(); g.arc(x * 32 + 16, y * 32 + 30, 17, Math.PI, 0); g.fill();
      g.globalAlpha = .35; g.fillStyle = '#000';
      g.fillRect(x * 32, y * 32 + 29, 32, 3);
    }
    g.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3);
    t.encoding = THREE.sRGBEncoding;
    cacheTex.set(kunci, t);
    return t;
  }
  function teksturTeks(baris, opsi) {
    opsi = opsi || {};
    const c = document.createElement('canvas');
    c.width = opsi.lebar || 512; c.height = opsi.tinggi || 256;
    const g = c.getContext('2d');
    g.fillStyle = opsi.latar || '#f5efe0'; g.fillRect(0, 0, c.width, c.height);
    if (opsi.bingkai) { g.strokeStyle = opsi.bingkai; g.lineWidth = 14; g.strokeRect(7, 7, c.width - 14, c.height - 14); }
    g.fillStyle = opsi.warna || '#333';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const n = baris.length;
    baris.forEach((b, i) => {
      const teks = typeof b === 'string' ? b : b.teks;
      const uk = (typeof b === 'object' && b.ukuran) || opsi.ukuran || 54;
      g.font = ((typeof b === 'object' && b.tebal === false) ? '' : 'bold ') + uk + 'px system-ui, sans-serif';
      if (typeof b === 'object' && b.warna) g.fillStyle = b.warna;
      g.fillText(teks, c.width / 2, c.height * (i + .5) / n);
      g.fillStyle = opsi.warna || '#333';
    });
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 4;
    return t;
  }

  const MAT = (warna, rough, tex) => new THREE.MeshStandardMaterial({
    color: warna, roughness: rough == null ? .92 : rough, metalness: 0, map: tex || null });
  const matDinding = hex => MAT(0xffffff, .95, teksturNoise(hex, ['#00000022', '#ffffff', '#8a7a5f'], 3));
  const matAspal = () => MAT(0xffffff, .98, teksturNoise('#43464a', ['#33363a', '#55585c', '#2c2e31'], 18));
  const matBeton = () => MAT(0xffffff, .95, teksturNoise('#a3a29a', ['#8f8e85', '#b5b4ab', '#7e7d74'], 10));
  const matRumput = () => MAT(0xffffff, 1, teksturNoise('#5f7d45', ['#4e6a38', '#6f8f52', '#57743f'], 26));
  const matTanah = () => MAT(0xffffff, 1, teksturNoise('#7d6a4f', ['#6b5a41', '#8f7c5c', '#5d4e38'], 16));
  const matKayu = (hex) => MAT(0xffffff, .9, teksturNoise(hex || '#8a6544', ['#75543a', '#9c7752', '#64472e'], 2));
  const matSeng = () => MAT(0xffffff, .6, teksturNoise('#9aa3a8', ['#868f96', '#aeb6bb', '#767f86'], 6));

  function B(grup, w, h, d, x, y, z, material, o) {
    o = o || {};
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z);
    if (o.rotY) m.rotation.y = o.rotY;
    if (o.rotX) m.rotation.x = o.rotX;
    if (o.rotZ) m.rotation.z = o.rotZ;
    m.castShadow = o.bayang !== false;
    m.receiveShadow = true;
    grup.add(m);
    return m;
  }
  function CYL(grup, rA, rB, h, x, y, z, material, o) {
    o = o || {};
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rA, rB, h, o.segmen || 16), material);
    m.position.set(x, y, z);
    if (o.rotY) m.rotation.y = o.rotY;
    if (o.rotX) m.rotation.x = o.rotX;
    if (o.rotZ) m.rotation.z = o.rotZ;
    m.castShadow = o.bayang !== false;
    m.receiveShadow = true;
    grup.add(m);
    return m;
  }
  function BOLA(grup, r, x, y, z, material, o) {
    o = o || {};
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, o.segmen || 14, 11), material);
    m.position.set(x, y, z);
    if (o.skalaY) m.scale.y = o.skalaY;
    m.castShadow = o.bayang !== false;
    m.receiveShadow = true;
    grup.add(m);
    return m;
  }
  // Atap pelana: prisma segitiga memanjang sumbu z, bubungan di tengah x.
  function atapPelana(grup, w, d, h, x, y, z, material, o) {
    o = o || {};
    const hw = w / 2, hd = d / 2;
    const v = [
      -hw, 0, -hd, hw, 0, -hd, 0, h, -hd,   // segitiga belakang
      hw, 0, hd, -hw, 0, hd, 0, h, hd,      // segitiga depan
    ];
    const idx = [0, 2, 1, 3, 5, 4, 0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 3, 0, 1, 3, 0, 3, 4];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const uv = [];
    for (let i = 0; i < 6; i++) uv.push((v[i * 3] + hw) / w * 2, (v[i * 3 + 2] + hd) / d * 2);
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    if (o.rotY) m.rotation.y = o.rotY;
    m.castShadow = true; m.receiveShadow = true;
    grup.add(m);
    // bubungan
    const bub = B(grup, .22, .14, d + .1, 0, 0, 0, o.matBubungan || material);
    bub.position.set(x, y + h + .03, z);
    if (o.rotY) { bub.rotation.y = o.rotY; }
    return m;
  }

  // ---------- konteks panggung ----------
  function buatKonteks(scene, nama, opsi) {
    biji = 11 + nama.length * 131;
    const grup = new THREE.Group();
    grup.name = 'panggung-' + nama;
    scene.add(grup);
    const ctx = {
      scene, grup, nama, opsi: opsi || {},
      lampuMalam: [], kacaJendela: [], figuran: [], animasi: [],
      janji: [], dimuat: 0, total: 0, waktu: 'siang', t: 0,
    };
    const hemi = new THREE.HemisphereLight(0xcfe4f5, 0x5f5a4a, .52);
    grup.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff2dd, 1.18);
    sun.position.set(38, 58, 26);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    const R = opsi && opsi.radiusBayangan || 42;
    sun.shadow.camera.left = -R; sun.shadow.camera.right = R;
    sun.shadow.camera.top = R; sun.shadow.camera.bottom = -R;
    sun.shadow.camera.far = 220;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = .03;
    grup.add(sun); grup.add(sun.target);
    // rim light halus dari belakang-kiri: memisahkan subjek dari latar
    const rim = new THREE.DirectionalLight(0xffe2b8, .38);
    rim.position.set(-30, 26, -42); grup.add(rim); grup.add(rim.target);
    ctx.hemi = hemi; ctx.sun = sun; ctx.rim = rim;
    return ctx;
  }
  const LANGIT = { siang: 0xa9c9e2, sore: 0xeab98d, malam: 0x182238 };
  function setWaktuCtx(ctx, mode) {
    ctx.waktu = mode;
    ctx.scene.background = new THREE.Color(LANGIT[mode] || LANGIT.siang);
    ctx.scene.fog = new THREE.Fog(LANGIT[mode] || LANGIT.siang, 34, 110); // haze atmosfer halus
    const { sun, hemi } = ctx;
    if (mode === 'sore') {
      sun.color.set(0xffb36b); sun.intensity = 1.02; sun.position.set(-58, 22, 30);
      hemi.color.set(0xf5cf9e); hemi.groundColor.set(0x5a4a3a); hemi.intensity = .44;
    } else if (mode === 'malam') {
      sun.color.set(0x8fb4e8); sun.intensity = .2; sun.position.set(26, 62, -38);
      hemi.color.set(0x33507a); hemi.groundColor.set(0x20241e); hemi.intensity = .3;
    } else {
      sun.color.set(0xfff2dd); sun.intensity = 1.18; sun.position.set(38, 58, 26);
      hemi.color.set(0xcfe4f5); hemi.groundColor.set(0x5f5a4a); hemi.intensity = .52;
    }
    ctx.lampuMalam.forEach(l => { l.intensity = mode === 'malam' ? l.userData.kuat : mode === 'sore' ? l.userData.kuat * .45 : 0; });
    ctx.kacaJendela.forEach(m => m.color.set(mode === 'malam' ? 0xffd9a0 : mode === 'sore' ? 0xf2c184 : 0x9fc4d4));
  }
  function bohlam(ctx, grup, x, y, z, kuat, jarak) {
    const kap = CYL(grup, .07, .2, .18, x, y + .14, z, MAT(0x3f4a42, .6), { segmen: 14 });
    const bolaMat = new THREE.MeshBasicMaterial({ color: 0xffe6b8 });
    BOLA(grup, .09, x, y, z, bolaMat, { bayang: false });
    const l = new THREE.PointLight(0xffc98a, 0, jarak || 15, 1.7);
    l.position.set(x, y - .1, z);
    l.userData.kuat = kuat || .95;
    grup.add(l);
    ctx.lampuMalam.push(l);
    return l;
  }
  function jendelaKaca(ctx, grup, w, h, x, y, z, rotY) {
    const m = new THREE.MeshBasicMaterial({ color: 0x9fc4d4 });
    ctx.kacaJendela.push(m);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    p.position.set(x, y, z);
    if (rotY) p.rotation.y = rotY;
    grup.add(p);
    return p;
  }

  // model packs CC0
  const cacheModel = new Map();
  function taruhPack(ctx, pack, berkas, x, z, o) {
    o = o || {}; ctx.total++;
    const base = (ctx.opsi.basePath || 'models/packs/');
    const url = base + pack + '/' + berkas + '.glb';
    if (!cacheModel.has(url)) {
      cacheModel.set(url, new Promise((res, rej) =>
        new THREE.GLTFLoader().load(url, g => res(g.scene), undefined, rej)));
    }
    const janji = cacheModel.get(url).then(tpl => {
      const obj = tpl.clone(true);
      const kotak = new THREE.Box3().setFromObject(obj);
      const ukuran = kotak.getSize(new THREE.Vector3());
      const tengah = kotak.getCenter(new THREE.Vector3());
      const skala = o.w ? o.w / Math.max(ukuran.x, ukuran.z, .001)
        : (o.h || 2) / Math.max(ukuran.y, .001);
      obj.scale.setScalar(skala);
      obj.position.set(-tengah.x * skala, -kotak.min.y * skala, -tengah.z * skala);
      obj.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      const g = new THREE.Group();
      g.position.set(x, o.y || 0, z); g.rotation.y = o.rot || 0;
      g.add(obj); ctx.grup.add(g);
      ctx.dimuat++;
      return g;
    }).catch(e => { console.warn('Panggung model gagal', berkas, e); ctx.dimuat++; });
    ctx.janji.push(janji);
    return janji;
  }

  // figuran warga lokal
  function figuran(ctx, skin, x, z, rotY, animasi, o) {
    o = o || {};
    if (!global.Blokman || ctx.opsi.figuran === false) return;
    const janji = global.Blokman.muat(skin, { tinggi: o.tinggi || 2.6 }).then(k => {
      k.grup.position.set(x, o.y || 0, z);
      k.grup.rotation.y = rotY || 0;
      k.setAnimasi(animasi || 'idle');
      if (o.ekspresi) k.setEkspresi(o.ekspresi);
      if (o.gesture) k.setAnimasi(o.gesture);
      ctx.grup.add(k.grup);
      k.userDataPanggung = o;
      ctx.figuran.push(k);
      return k;
    }).catch(e => console.warn('Figuran gagal', skin, e));
    ctx.janji.push(janji);
    return janji;
  }
  function updateCtx(ctx, dt) {
    ctx.t += dt;
    for (const k of ctx.figuran) {
      const o = k.userDataPanggung || {};
      if (o.jalan && !k.tujuan) {
        const tujuan = o.balik ? o.jalan.awal : o.jalan.akhir;
        o.balik = !o.balik;
        k.jalanKe(tujuan[0], tujuan[1], { kecepatan: o.jalan.kecepatan || 1.7 });
      }
      k.update(dt);
    }
    for (const fn of ctx.animasi) fn(dt, ctx.t);
  }

  // ---------- elemen bersama ----------
  function tanahDasar(ctx, ukuran, material) {
    const t = new THREE.Mesh(new THREE.PlaneGeometry(ukuran, ukuran), material || matRumput());
    t.rotation.x = -Math.PI / 2; t.position.y = -.03; t.receiveShadow = true;
    ctx.grup.add(t);
    return t;
  }
  function jalanAspal(ctx, w, d, x, z, rotY) {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rotY || 0;
    ctx.grup.add(g);
    const a = new THREE.Mesh(new THREE.PlaneGeometry(w, d), matAspal());
    a.rotation.x = -Math.PI / 2; a.position.y = .01; a.receiveShadow = true; g.add(a);
    // tepi paving + garis tengah putus-putus samar (jalan kampung)
    B(g, .5, .07, d, -w / 2 + .25, .035, 0, matBeton(), { bayang: false });
    B(g, .5, .07, d, w / 2 - .25, .035, 0, matBeton(), { bayang: false });
    for (let zz = -d / 2 + 3; zz < d / 2 - 2; zz += 5) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(.18, 2.2), MAT(0xe8e2cc, .85));
      m.rotation.x = -Math.PI / 2; m.position.set(0, .025, zz); g.add(m);
    }
    return g;
  }
  function potTanaman(grup, x, z, skala) {
    skala = skala || 1;
    CYL(grup, .3 * skala, .22 * skala, .42 * skala, x, .21 * skala, z, MAT(0xa85f3d, .95), { segmen: 12 });
    const hijau = MAT(0xffffff, 1, teksturNoise('#4e7a3c', ['#3f6530', '#5f8c4a'], 2));
    BOLA(grup, .4 * skala, x, .72 * skala, z, hijau, { skalaY: .85 });
    BOLA(grup, .27 * skala, x + .25 * skala, .58 * skala, z + .12, hijau, { skalaY: .8 });
    BOLA(grup, .1 * skala, x - .2 * skala, .88 * skala, z + .15, MAT(0xd95763, .8), { bayang: false });
    BOLA(grup, .09 * skala, x + .28 * skala, .8 * skala, z - .18, MAT(0xe8a13c, .8), { bayang: false });
  }
  function pohon(grup, x, z, skala, jenis) {
    skala = skala || 1;
    const batang = matKayu('#6b4e33');
    CYL(grup, .16 * skala, .26 * skala, 2.6 * skala, x, 1.3 * skala, z, batang, { segmen: 9 });
    if (jenis === 'palem') {
      const daun = MAT(0xffffff, 1, teksturNoise('#4a7d3e', ['#3c6832', '#5a8f4c'], 2));
      for (let i = 0; i < 7; i++) {
        const a = i / 7 * Math.PI * 2;
        const d = B(grup, .28 * skala, .05, 2.2 * skala,
          x + Math.sin(a) * 1.05 * skala, 2.85 * skala, z + Math.cos(a) * 1.05 * skala, daun,
          { rotY: a, rotX: .5 });
        d.rotation.order = 'YXZ';
      }
      BOLA(grup, .22 * skala, x, 2.62 * skala, z, MAT(0x7a5c33, .95));
      return;
    }
    const hijau = MAT(0xffffff, 1, teksturNoise('#527f40', ['#426a33', '#63914d', '#4a7539'], 3));
    BOLA(grup, 1.55 * skala, x, 3.6 * skala, z, hijau, { skalaY: .88 });
    BOLA(grup, 1.05 * skala, x + 1.05 * skala, 3.0 * skala, z + .4 * skala, hijau, { skalaY: .85 });
    BOLA(grup, .95 * skala, x - 1.0 * skala, 3.15 * skala, z - .35 * skala, hijau, { skalaY: .85 });
    BOLA(grup, .8 * skala, x + .2 * skala, 4.5 * skala, z - .5 * skala, hijau, { skalaY: .9 });
  }
  function kabel(grup, a, b, kendur) {
    const tengah = a.clone().add(b).multiplyScalar(.5);
    tengah.y -= kendur == null ? .7 : kendur;
    const kurva = new THREE.QuadraticBezierCurve3(a, tengah, b);
    const m = new THREE.Mesh(new THREE.TubeGeometry(kurva, 20, .022, 5), MAT(0x22242a, .7));
    grup.add(m);
    return m;
  }
  function tiangListrik(ctx, x, z) {
    const g = ctx.grup;
    CYL(g, .11, .15, 8.6, x, 4.3, z, MAT(0x6e6a63, .85), { segmen: 10 });
    B(g, 2.0, .12, .12, x, 8.15, z, MAT(0x5a564f, .85));
    B(g, 1.5, .1, .1, x, 7.55, z, MAT(0x5a564f, .85));
    CYL(g, .34, .34, .85, x + .55, 7.1, z, MAT(0x7d8894, .55), { segmen: 12 }); // trafo
    return new THREE.Vector3(x, 8.15, z);
  }
  function motor(grup, x, z, rotY, warna) {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rotY || 0;
    grup.add(g);
    const bodi = MAT(warna || 0x2e4a6b, .45);
    const hitam = MAT(0x1e2023, .8);
    for (const zz of [.78, -.78]) {
      const roda = CYL(g, .36, .36, .13, 0, .36, zz, hitam, { segmen: 18 });
      roda.rotation.z = Math.PI / 2;
      const velg = CYL(g, .17, .17, .15, 0, .36, zz, MAT(0xb9bec4, .4), { segmen: 12 });
      velg.rotation.z = Math.PI / 2;
    }
    B(g, .42, .3, 1.15, 0, .62, -.28, bodi);                       // bodi belakang
    B(g, .4, .16, .95, 0, .86, -.42, hitam);                        // jok
    const dek = B(g, .44, .34, .75, 0, .55, .42, bodi); dek.rotation.x = -.28;  // dek depan
    B(g, .46, .5, .16, 0, .92, .72, bodi).rotation.x = -.22;        // tameng depan
    CYL(g, .035, .035, .62, 0, 1.22, .62, hitam, { segmen: 8 }).rotation.z = Math.PI / 2; // stang
    B(g, .2, .13, .04, -.36, 1.42, .6, hitam);                      // spion
    B(g, .2, .13, .04, .36, 1.42, .6, hitam);
    B(g, .3, .2, .05, 0, .78, .84, MAT(0xf2e9c9, .5));              // lampu
    B(g, .34, .24, .04, 0, .52, -.92, MAT(0x22242a, .6));           // plat
    const miring = B(g, .05, .55, .05, -.3, .26, -.1, hitam); miring.rotation.z = .5; // standar
    g.rotation.z = .045;
    return g;
  }
  function jemuran(ctx, a, b, tinggi) {
    const g = ctx.grup;
    kabel(g, new THREE.Vector3(a[0], tinggi, a[1]), new THREE.Vector3(b[0], tinggi, b[1]), .18);
    const warnaKain = [0xe8e2d2, 0x7fa8c9, 0xd98a9a, 0x8fbc8f, 0xe8c87a, 0xb8a8d8];
    const kain = [];
    for (let i = 0; i < 5; i++) {
      const t = .14 + i * .18;
      const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
      const arah = Math.atan2(b[0] - a[0], b[1] - a[1]);
      const k = B(g, .72, .95, .04, x, tinggi - .55, z, MAT(warnaKain[i % warnaKain.length], 1),
        { rotY: arah + Math.PI / 2 });
      kain.push(k);
    }
    ctx.animasi.push((dt, t) => kain.forEach((k, i) => { k.rotation.x = Math.sin(t * 1.6 + i * 1.3) * .09; }));
  }
  function pagar(grup, x, z, panjang, rotY, warna) {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rotY || 0;
    grup.add(g);
    const m = MAT(warna || 0x8a8d90, .7);
    B(g, panjang, .09, .09, 0, .92, 0, m);
    B(g, panjang, .09, .09, 0, .45, 0, m);
    const n = Math.max(2, Math.round(panjang / .55));
    for (let i = 0; i <= n; i++) B(g, .07, .98, .07, -panjang / 2 + i * panjang / n, .49, 0, m);
    return g;
  }

  // Papan teks: bidang teks canvas + papan belakang.
  function papan(grup, w, h, x, y, z, baris, o) {
    o = o || {};
    const rotY = o.rotY || 0;
    if (o.belakang !== false)
      B(grup, w + .14, h + .14, .08, x - Math.sin(rotY) * .06, y, z - Math.cos(rotY) * .06,
        MAT(o.warnaBelakang || 0x5d4a33, .9), { rotY });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({ roughness: .9, map: teksturTeks(baris, o.tekstur || {}) }));
    p.position.set(x, y, z);
    if (rotY) p.rotation.y = rotY;
    grup.add(p);
    return p;
  }
  // Bangku panjang bersandaran; menghadap +z lokal (sandaran di -z).
  function bangkuPanjang(grup, x, z, rotY, panjang, warna, y) {
    const g = new THREE.Group();
    g.position.set(x, y || 0, z); g.rotation.y = rotY || 0;
    grup.add(g);
    const m = MAT(warna || 0x8a6544, .9);
    B(g, panjang, .14, .82, 0, .92, 0, m);
    B(g, panjang, .72, .11, 0, 1.42, -.4, m);
    for (const sx of [-1, 0, 1]) B(g, .15, .88, .7, sx * (panjang / 2 - .35), .45, 0, MAT(0x6f5136, .9));
    return g;
  }
  // Kursi plastik hajatan; menghadap +z lokal.
  function kursiPlastik(grup, x, z, rotY, warna, y) {
    const g = new THREE.Group();
    g.position.set(x, y || 0, z); g.rotation.y = rotY || 0;
    grup.add(g);
    const m = MAT(warna || 0x3a7db8, .65);
    B(g, .78, .09, .74, 0, .78, 0, m);
    const sandaran = B(g, .78, .95, .09, 0, 1.32, -.38, m);
    sandaran.rotation.x = -.1;
    for (const [sx, sz] of [[-.32, -.3], [.32, -.3], [-.32, .3], [.32, .3]])
      B(g, .09, .78, .09, sx, .39, sz, m);
    return g;
  }
  // Tiang bendera merah-putih berkibar pelan.
  function tiangBendera(ctx, x, z, tinggi) {
    const g = ctx.grup;
    tinggi = tinggi || 8;
    CYL(g, .55, .7, .5, x, .25, z, matBeton(), { segmen: 14 });
    CYL(g, .055, .075, tinggi, x, tinggi / 2 + .4, z, MAT(0xb9bec4, .4), { segmen: 10 });
    BOLA(g, .13, x, tinggi + .52, z, MAT(0xc9a227, .4), { segmen: 12 });
    const bendera = new THREE.Group();
    bendera.position.set(x, tinggi + .32, z);
    g.add(bendera);
    B(bendera, 1.85, .44, .035, .96, -.24, 0, MAT(0xc22e2e, .95), { bayang: false });
    B(bendera, 1.85, .44, .035, .96, -.68, 0, MAT(0xf5f2e8, .95), { bayang: false });
    ctx.animasi.push((dt, t) => {
      bendera.rotation.y = Math.sin(t * 1.25 + x) * .22;
      bendera.rotation.z = Math.sin(t * 2.1 + z) * .045;
    });
    return bendera;
  }
  // Tumpukan ban bekas.
  function tumpukBan(grup, x, z, jumlah) {
    const hitam = MAT(0x22242a, .95);
    for (let i = 0; i < (jumlah || 3); i++) {
      const ban = new THREE.Mesh(new THREE.TorusGeometry(.4, .18, 10, 22), hitam);
      ban.rotation.x = Math.PI / 2;
      ban.position.set(x + (i % 2 ? .05 : -.04), .19 + i * .35, z);
      ban.castShadow = true; ban.receiveShadow = true;
      grup.add(ban);
    }
    CYL(grup, .3, .3, .07, x, .19 + (jumlah || 3) * .35 - .12, z, MAT(0x9aa0a6, .45), { segmen: 16 });
  }
  // Rak gondola minimarket: rangka + 3 tingkat produk warna-warni dua sisi.
  // Memanjang sumbu x lokal; rotY untuk orientasi lorong.
  function rakGondola(grup, x, z, rotY, panjang) {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rotY || 0;
    grup.add(g);
    const rangka = MAT(0xd8dcd8, .55);
    B(g, panjang, 2.05, .16, 0, 1.18, 0, rangka);
    B(g, panjang + .1, .14, 1.0, 0, .12, 0, MAT(0x2456a6, .7));
    const warnaProduk = [0xc94f3c, 0xe8a13c, 0x3a7db8, 0x4a9a5c, 0xe8d95a, 0x9a5ab8, 0xf0e6d2, 0x3aa8a0];
    for (let tingkat = 0; tingkat < 3; tingkat++) {
      const y = .62 + tingkat * .58;
      B(g, panjang, .06, .98, 0, y - .24, 0, rangka, { bayang: false });
      const n = Math.floor(panjang / .42);
      for (let i = 0; i < n; i++) {
        for (const sisi of [-1, 1]) {
          const px = -panjang / 2 + .28 + i * .42;
          const h = .34 + ((i + tingkat) % 3) * .07;
          B(g, .32, h, .3, px, y + h / 2 - .22, sisi * .3,
            MAT(warnaProduk[(i * 2 + tingkat * 3 + (sisi > 0 ? 1 : 0)) % warnaProduk.length], .85),
            { bayang: false });
        }
      }
    }
    B(g, panjang, .1, 1.0, 0, 2.28, 0, MAT(0x2456a6, .7));
    return g;
  }
  // Palang hijau kesehatan di papan putih; menghadap +z lokal.
  function palangHijau(grup, x, y, z, skala) {
    skala = skala || 1;
    B(grup, 1.15 * skala, 1.15 * skala, .09, x, y, z, MAT(0xf5f7f2, .8));
    const hijau = MAT(0x1f9a4d, .7);
    B(grup, .34 * skala, .92 * skala, .06, x, y, z + .07, hijau, { bayang: false });
    B(grup, .92 * skala, .34 * skala, .06, x, y, z + .07, hijau, { bayang: false });
  }

  // Rumah kampung lokal: dinding noise, atap genteng, teras, pagar, pot.
  // Menghadap +z lokal; rotY untuk orientasi ke jalan.
  function rumahKampung(ctx, x, z, rotY, o) {
    o = o || {};
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rotY || 0;
    ctx.grup.add(g);
    const W = o.lebar || 7, D = o.dalam || 6.5, T = o.tinggi || 3.7;
    const dinding = matDinding(o.dinding || '#e6d7b8');
    const aksen = MAT(o.aksen || 0x7a4a32, .85);
    B(g, W + .5, .5, D + .5, 0, .25, 0, matBeton());                    // plinth
    B(g, W, T, D, 0, T / 2 + .4, 0, dinding);                           // badan
    B(g, W + .06, .85, D + .06, 0, .82, 0, matDinding(o.bawah || '#b8a888')); // panel bawah
    // atap genteng pelana + lisplang
    const atapMat = MAT(0xffffff, .95, teksturGenteng(o.atap || '#a8542f', '#8c4023'));
    atapPelana(g, W + 1.5, D + 1.3, o.atapTinggi || 2.1, 0, T + .4, 0, atapMat,
      { matBubungan: MAT(0x7c3a20, .95) });
    B(g, W + 1.56, .16, .1, 0, T + .42, D / 2 + .66, aksen);
    B(g, W + 1.56, .16, .1, 0, T + .42, -D / 2 - .66, aksen);
    // teras depan + tiang + atap teras seng
    const terasD = 1.7;
    B(g, W * .92, .22, terasD, 0, .36, D / 2 + terasD / 2, matBeton());
    for (const sx of [-1, 1]) CYL(g, .09, .09, 2.6, sx * W * .42, 1.72, D / 2 + terasD - .25, aksen, { segmen: 10 });
    const atapTeras = B(g, W * .98, .09, terasD + .7, 0, 3.12, D / 2 + terasD / 2 - .1, matSeng());
    atapTeras.rotation.x = .16;
    // pintu + kusen + undakan
    const pintuX = o.pintuX == null ? -W * .22 : o.pintuX;
    B(g, 1.24, 2.72, .14, pintuX, 1.78, D / 2 + .03, aksen);
    B(g, 1.04, 2.52, .1, pintuX, 1.68, D / 2 + .08, matKayu(o.pintu || '#6f4a2e'));
    BOLA(g, .06, pintuX + .36, 1.68, D / 2 + .16, MAT(0xc9a227, .4), { bayang: false });
    B(g, 1.5, .18, .7, pintuX, .09, D / 2 + terasD + .3, matBeton());
    // jendela depan berteralis + gorden
    for (const jx of [W * .26, -W * .38]) {
      if (Math.abs(jx - pintuX) < 1.3) continue;
      B(g, 1.5, 1.7, .12, jx, 2.25, D / 2 + .03, MAT(0xf2ead8, .85));
      jendelaKaca(ctx, g, 1.3, 1.5, jx, 2.25, D / 2 + .1);
      for (let i = -2; i <= 2; i++) B(g, .045, 1.5, .045, jx + i * .26, 2.25, D / 2 + .14, MAT(0x3c4046, .6), { bayang: false });
      B(g, 1.3, .045, .045, jx, 2.25, D / 2 + .14, MAT(0x3c4046, .6), { bayang: false });
      B(g, .34, 1.5, .05, jx - .48, 2.25, D / 2 + .12, MAT(o.gorden || 0xc9d6c2, 1), { bayang: false });
      B(g, .34, 1.5, .05, jx + .48, 2.25, D / 2 + .12, MAT(o.gorden || 0xc9d6c2, 1), { bayang: false });
    }
    // jendela samping kecil
    B(g, .12, 1.1, 1.1, W / 2 + .03, 2.5, 0, MAT(0xf2ead8, .85));
    jendelaKaca(ctx, g, .95, .95, W / 2 + .1, 2.5, 0, Math.PI / 2);
    // AC + parabola (detail lokal)
    if (o.ac !== false) {
      B(g, .95, .7, .34, W * .34, 3.15, D / 2 + .2, MAT(0xd8dcd8, .6));
      CYL(g, .24, .24, .05, W * .34, 3.15, D / 2 + .39, MAT(0x9aa0a0, .6), { segmen: 16 }).rotation.x = Math.PI / 2;
    }
    if (o.parabola) {
      const p = CYL(g, .62, .18, .3, -W * .3, T + 1.15, D * .18, MAT(0xe2e2da, .55), { segmen: 18 });
      p.rotation.x = -.9;
      CYL(g, .04, .04, 1.0, -W * .3, T + .75, D * .18, MAT(0x777, .6), { segmen: 8 });
    }
    // halaman depan: pagar + gerbang + pot + pohon kecil
    if (o.halaman !== false) {
      const hz = D / 2 + terasD + 2.3;
      B(g, W + 1.6, .08, 2.5, 0, .04, D / 2 + terasD + 1.15, matRumput(), { bayang: false });
      pagar(g, -W * .3, hz, W * .42, 0, o.pagar || 0x7d8a7a);
      pagar(g, W * .32, hz, W * .36, 0, o.pagar || 0x7d8a7a);
      B(g, .16, 1.25, .16, -.42, .62, hz, aksen);
      B(g, .16, 1.25, .16, .42, .62, hz, aksen);
      potTanaman(g, -W * .4, D / 2 + terasD + .55, 1);
      potTanaman(g, W * .42, D / 2 + terasD + .5, .85);
      potTanaman(g, pintuX + 1.05, D / 2 + terasD - .35, .75);
      if (o.pohonDepan) pohon(g, W * .52, hz - .7, .95);
    }
    return g;
  }

  // ---------- 1. Jalan kampung + gang ----------
  function bangunJalanKampung(ctx) {
    tanahDasar(ctx, 170);
    jalanAspal(ctx, 6.8, 86, 0, 0);
    // gang sempit ke kanan di z=4..8
    const gang = new THREE.Mesh(new THREE.PlaneGeometry(26, 2.6),
      MAT(0xffffff, .98, teksturNoise('#8d8578', ['#7a7264', '#9d968a'], 12)));
    gang.rotation.x = -Math.PI / 2; gang.position.set(16.5, .015, 6);
    gang.receiveShadow = true; ctx.grup.add(gang);

    const palet = [
      { dinding: '#e8d9b8', atap: '#a8542f', aksen: 0x7a4a32 },
      { dinding: '#cfe0d2', atap: '#8c4a34', aksen: 0x4a6b52 },
      { dinding: '#f0e2cc', atap: '#96502e', aksen: 0x8a5a3a, parabola: true },
      { dinding: '#d8e2ea', atap: '#7d4630', aksen: 0x4a5f74 },
      { dinding: '#eed9c4', atap: '#b05a30', aksen: 0x96603a },
      { dinding: '#e2dcc8', atap: '#8a4a2c', aksen: 0x6b5a3a, parabola: true },
      { dinding: '#dccfc0', atap: '#a04e2e', aksen: 0x74503a },
      { dinding: '#e6e0ce', atap: '#93502f', aksen: 0x5f6b4a },
    ];
    let pi = 0;
    // kiri jalan menghadap +x, kanan menghadap -x; celah gang di kanan z 2..10
    for (const sisi of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const z = -30 + i * 15 + (sisi > 0 ? 4 : 0);
        if (sisi > 0 && z > 0 && z < 13) continue; // celah gang
        const p = palet[pi++ % palet.length];
        rumahKampung(ctx, sisi * 11.5, z, sisi > 0 ? -Math.PI / 2 : Math.PI / 2,
          Object.assign({}, p, { lebar: 7 + (pi % 3), pohonDepan: pi % 3 === 0 }));
      }
    }
    // rumah ujung gang + dinding gang berlumut
    rumahKampung(ctx, 31, 6, -Math.PI / 2, Object.assign({}, palet[2], { lebar: 6.5 }));
    const lumut = MAT(0xffffff, 1, teksturNoise('#a9a294', ['#6f7d5a', '#8a9478', '#5d6b4c', '#b5b0a2'], 8));
    B(ctx.grup, 22, 3.1, .35, 16.5, 1.55, 4.55, lumut);
    B(ctx.grup, 22, 2.7, .35, 16.5, 1.35, 7.45, lumut);
    jemuran(ctx, [10, 4.8], [19, 7.2], 3.15);
    potTanaman(ctx.grup, 7.2, 4.9, .9);
    potTanaman(ctx.grup, 12.5, 7.0, .8);
    potTanaman(ctx.grup, 20, 5.0, 1);
    motor(ctx.grup, 9.5, 6.9, 1.45, 0x8c2f2f);
    bohlam(ctx, ctx.grup, 13, 3.0, 6, .8, 11); // lampu gang
    CYL(ctx.grup, .03, .03, .7, 13, 3.45, 6, MAT(0x333, .7), { segmen: 6 });

    // tiang listrik + kabel melintang
    const puncak = [];
    for (const z of [-32, -12, 8, 28]) puncak.push(tiangListrik(ctx, -5.4, z));
    for (let i = 0; i < puncak.length - 1; i++) {
      kabel(ctx.grup, puncak[i].clone().add(new THREE.Vector3(-.9, 0, 0)),
        puncak[i + 1].clone().add(new THREE.Vector3(-.9, 0, 0)), .8);
      kabel(ctx.grup, puncak[i].clone().add(new THREE.Vector3(.9, 0, 0)),
        puncak[i + 1].clone().add(new THREE.Vector3(.9, 0, 0)), .8);
      kabel(ctx.grup, puncak[i].clone().add(new THREE.Vector3(0, -.6, 0)),
        puncak[i + 1].clone().add(new THREE.Vector3(0, -.6, 0)), .95);
    }
    kabel(ctx.grup, puncak[2].clone(), new THREE.Vector3(9, 5.2, 14), 1.1);
    kabel(ctx.grup, puncak[1].clone(), new THREE.Vector3(10, 5.4, -8), 1.1);

    motor(ctx.grup, 4.9, -14, .12, 0x2e4a6b);
    motor(ctx.grup, -4.9, 17, Math.PI - .1, 0x3c3c40);
    motor(ctx.grup, 5.0, 24, -.08, 0x6b7a3a);
    pohon(ctx.grup, -7.5, -22, 1.15);
    pohon(ctx.grup, 7.8, -26, 1.0);
    pohon(ctx.grup, -8, 33, 1.25);
    pohon(ctx.grup, 18, -16, 1.1, 'palem');
    pohon(ctx.grup, -17, 12, 1.0, 'palem');
    taruhPack(ctx, 'nature', 'plant_bush', -6.2, 2, { h: 1.1 });
    taruhPack(ctx, 'nature', 'plant_bushLarge', 6.4, -6, { h: 1.4 });
    // gerobak bakso sederhana di pinggir
    const gr = new THREE.Group(); gr.position.set(-5.6, 0, -3); gr.rotation.y = .2; ctx.grup.add(gr);
    B(gr, 1.5, 1.05, .95, 0, .95, 0, matKayu('#7a5a3c'));
    B(gr, 1.6, .08, 1.05, 0, 1.52, 0, MAT(0xd8d8d0, .5));
    CYL(gr, .34, .34, .5, -.35, 1.82, 0, MAT(0xb9bec4, .35), { segmen: 16 });
    B(gr, 1.7, .07, 1.25, 0, 2.35, 0, MAT(0x3a7d5c, .9)).rotation.z = .06;
    for (const sx of [-1, 1]) CYL(gr, .035, .035, .85, sx * .72, 1.95, .5, MAT(0x555, .7), { segmen: 8 });
    for (const sx of [-1, 1]) {
      const roda = CYL(gr, .3, .3, .09, sx * .8, .3, 0, MAT(0x2a2a2a, .8), { segmen: 14 });
      roda.rotation.z = Math.PI / 2;
    }
    const spanduk = new THREE.Mesh(new THREE.PlaneGeometry(1.45, .42),
      new THREE.MeshStandardMaterial({ map: teksturTeks(['BAKSO MAS TO'], { latar: '#f7f2df', warna: '#a83226', ukuran: 62, lebar: 512, tinggi: 150 }), roughness: .9 }));
    spanduk.position.set(0, .98, .49); gr.add(spanduk);

    figuran(ctx, 'pak-rt', 1.6, 14, Math.PI, 'jalan',
      { jalan: { awal: [1.6, 14], akhir: [1.6, -16], kecepatan: 1.6 } });
    figuran(ctx, 'anak-sd', -1.8, -20, 0, 'jalan',
      { jalan: { awal: [-1.8, -20], akhir: [-1.8, 18], kecepatan: 2.1 } });
    figuran(ctx, 'ibu-daster', 6.4, 9.5, -1.2, 'idle');
    figuran(ctx, 'mas-ojol', 4.2, -12.6, .4, 'idle');
    figuran(ctx, 'nenek-kebaya', -6.3, -1.2, 1.35, 'idle');
    figuran(ctx, 'bapak-warung', -4.4, -4.6, .9, 'idle');

    return {
      lebar: { label: '🎬 Lebar', posisi: [10, 13, 36], target: [0, 2, -4], fov: 50 },
      mata: { label: '🚶 Setinggi mata', posisi: [.4, 3.0, 24], target: [.2, 2.5, -24], fov: 66 },
      dekat: { label: '👤 Dekat gang', posisi: [3.2, 2.9, 11.5], target: [13, 2.2, 6], fov: 55 },
      atas: { label: '🦅 Dari atas', posisi: [0, 46, 20], target: [2, 0, 0], fov: 48 },
    };
  }

  // ---------- 2. Pos ronda ----------
  function bangunPosRonda(ctx) {
    tanahDasar(ctx, 150);
    jalanAspal(ctx, 6.4, 70, 0, 9.5, Math.PI / 2);
    // rumah latar
    rumahKampung(ctx, -13, -13, .5, { dinding: '#e8d9b8', atap: '#a8542f', aksen: 0x7a4a32 });
    rumahKampung(ctx, 13.5, -14, -.45, { dinding: '#cfe0d2', atap: '#8c4a34', aksen: 0x4a6b52, parabola: true });
    rumahKampung(ctx, 0, -21, 0, { dinding: '#f0e2cc', atap: '#96502e', aksen: 0x8a5a3a });
    pohon(ctx.grup, -8.5, -4, 1.35);
    pohon(ctx.grup, 9, -5.5, 1.1);
    pohon(ctx.grup, -15, 3, 1.0, 'palem');

    const g = new THREE.Group(); g.position.set(0, 0, 0); ctx.grup.add(g);
    const kayu = matKayu('#8a6544'), kayuTua = matKayu('#6f5136'), bambu = MAT(0xc9b078, .9);
    // panggung kayu + tangga
    B(g, 7.6, .5, 5.6, 0, .55, 0, kayuTua);
    for (let i = 0; i < 9; i++) B(g, 7.6, .09, .56, 0, .84, -2.5 + i * .62, matKayu(i % 2 ? '#96714c' : '#86603e'), { bayang: false });
    B(g, 2.2, .18, .8, 0, .55, 3.15, kayu);
    B(g, 2.2, .18, .8, 0, .22, 3.75, kayu);
    // tiang + atap pelana genteng
    for (const [sx, sz] of [[-3.4, -2.4], [3.4, -2.4], [-3.4, 2.4], [3.4, 2.4]])
      CYL(g, .13, .15, 3.6, sx, 2.65, sz, kayuTua, { segmen: 10 });
    B(g, 7.4, .14, .14, 0, 4.32, 2.4, kayuTua);
    B(g, 7.4, .14, .14, 0, 4.32, -2.4, kayuTua);
    atapPelana(g, 9.2, 7.2, 2.0, 0, 4.45, 0,
      MAT(0xffffff, .95, teksturGenteng('#9c4e2c', '#7e3c20')), { matBubungan: MAT(0x6e3519, .95) });
    // dinding belakang separuh (papan) + papan jadwal
    for (let i = 0; i < 12; i++) B(g, .6, 2.5, .08, -3.3 + i * .6, 2.1, -2.55, matKayu(i % 2 ? '#7d5c3e' : '#8d6a48'));
    const jadwal = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.7),
      new THREE.MeshStandardMaterial({ roughness: .9, map: teksturTeks([
        { teks: 'JADWAL RONDA', ukuran: 58 }, { teks: 'Senin — Pak RT', ukuran: 44, tebal: false },
        { teks: 'Selasa — Mas Budi', ukuran: 44, tebal: false }, { teks: 'Rabu — Kakek Wiryo', ukuran: 44, tebal: false },
      ], { latar: '#f5efe0', warna: '#33302a', bingkai: '#6f5136', lebar: 512, tinggi: 350 }) }));
    jadwal.position.set(-1.7, 2.75, -2.48); g.add(jadwal);
    const papanNama = new THREE.Mesh(new THREE.PlaneGeometry(3.4, .8),
      new THREE.MeshStandardMaterial({ roughness: .9, map: teksturTeks(['POS RONDA RT 04'],
        { latar: '#2e5d43', warna: '#f5efe0', ukuran: 74, lebar: 640, tinggi: 150 }) }));
    papanNama.position.set(0, 4.05, 2.62); g.add(papanNama);
    // bangku panjang L + sandaran
    B(g, 6.4, .16, .95, 0, 1.32, -1.85, kayu);
    B(g, 6.4, .85, .12, 0, 1.85, -2.32, kayu);
    B(g, .95, .16, 3.6, -3.05, 1.32, .35, kayu);
    for (const [x, z] of [[-2.9, -1.85], [0, -1.85], [2.9, -1.85], [-3.05, -.9], [-3.05, 1.7]])
      B(g, .16, .55, .8, x, 1.05, z, kayuTua);
    // sarung tersampir di sandaran (kain kotak-kotak)
    const sarungTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const x2 = c.getContext('2d');
      x2.fillStyle = '#3a6b4f'; x2.fillRect(0, 0, 128, 128);
      x2.fillStyle = '#e8d9a0';
      for (let i = 0; i < 128; i += 16) { x2.fillRect(i, 0, 3, 128); x2.fillRect(0, i, 128, 3); }
      const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
      t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
    })();
    const sarung = B(g, 1.5, 1.15, .07, 2.15, 1.95, -2.24,
      new THREE.MeshStandardMaterial({ map: sarungTex, roughness: 1 }));
    sarung.rotation.x = .1;
    // meja kecil + teko + cangkir kopi
    B(g, 1.7, .1, .95, .6, 1.5, -.55, kayu);
    for (const [x, z] of [[-.1, -.9], [1.3, -.9], [-.1, -.2], [1.3, -.2]])
      B(g, .1, .68, .1, x, 1.14, z, kayuTua);
    CYL(g, .2, .27, .42, .25, 1.77, -.6, MAT(0x9aa4ac, .35), { segmen: 14 });      // teko
    BOLA(g, .07, .25, 2.02, -.6, MAT(0x333, .6), { bayang: false });
    const cerat = CYL(g, .035, .05, .34, .5, 1.86, -.6, MAT(0x9aa4ac, .35), { segmen: 8 });
    cerat.rotation.z = -.8;
    for (const [x, z] of [[.75, -.75], [1.05, -.4], [.55, -.32]]) {
      CYL(g, .11, .085, .13, x, 1.62, z, MAT(0xf2ead8, .5), { segmen: 12 });
      CYL(g, .095, .095, .02, x, 1.685, z, MAT(0x2e1c10, .35), { segmen: 12, bayang: false });
    }
    // gorengan di piring
    CYL(g, .3, .22, .06, 1.25, 1.58, -.78, MAT(0xf2ead8, .5), { segmen: 14 });
    for (let i = 0; i < 5; i++)
      BOLA(g, .1, 1.25 + Math.cos(i * 2.2) * .15, 1.66, -.78 + Math.sin(i * 2.2) * .15,
        MAT(0xc98a3c, .95), { skalaY: .7, bayang: false });
    // kentongan gantung di tiang kanan depan
    const kentongan = new THREE.Group(); kentongan.position.set(3.4, 4.3, 2.4); g.add(kentongan);
    CYL(kentongan, .025, .025, .85, 0, -.42, 0, MAT(0x8a7a5a, .9), { segmen: 6 });
    const badanK = CYL(kentongan, .17, .13, 1.15, 0, -1.45, 0, matKayu('#7a4a2a'), { segmen: 14 });
    B(kentongan, .1, .62, .05, 0, -1.45, .15, MAT(0x2e1c10, .95), { bayang: false }); // celah bunyi
    const pemukul = CYL(kentongan, .035, .045, .62, .34, -1.5, .12, matKayu('#a87c50'), { segmen: 8 });
    pemukul.rotation.z = .35;
    ctx.animasi.push((dt, t) => { kentongan.rotation.x = Math.sin(t * .9) * .045; kentongan.rotation.z = Math.cos(t * .7) * .035; });
    // bohlam gantung tengah + lampu jalan depan
    CYL(g, .025, .025, .8, 0, 4.9, 0, MAT(0x333, .7), { segmen: 6 });
    bohlam(ctx, g, 0, 4.42, 0, 1.25, 17);
    const tiangLampu = CYL(ctx.grup, .07, .09, 4.6, 6.8, 2.3, 5.2, MAT(0x4a5058, .6), { segmen: 10 });
    B(ctx.grup, 1.3, .09, .09, 6.25, 4.58, 5.2, MAT(0x4a5058, .6));
    bohlam(ctx, ctx.grup, 5.7, 4.42, 5.2, .9, 16);
    // pagar bambu sebagian + pot + motor parkir
    for (let i = 0; i < 14; i++) {
      if (i > 5 && i < 9) continue;
      CYL(ctx.grup, .045, .045, 1.05, -6.5 + i, .52, 4.6, bambu, { segmen: 7 });
    }
    B(ctx.grup, 13, .07, .07, 0, .88, 4.6, bambu);
    potTanaman(ctx.grup, -4.6, 3.4, 1.1);
    potTanaman(ctx.grup, 4.7, 3.3, .95);
    motor(ctx.grup, 5.6, 2.2, -.5, 0x2e4a6b);
    taruhPack(ctx, 'nature', 'plant_bush', -5.8, -2.5, { h: 1.2 });
    taruhPack(ctx, 'nature', 'rock_largeA', 6.2, -3.4, { h: .8 });

    // bapak-bapak duduk ngobrol (bangku y=1.4, figuran duduk diturunkan)
    figuran(ctx, 'bapak-ronda', -1.9, -1.8, .15, 'duduk', { y: .98 });
    figuran(ctx, 'pak-rt', -.15, -1.8, -.1, 'duduk', { y: .98 });
    figuran(ctx, 'kakek-sarung', 1.75, -1.8, -.3, 'duduk', { y: .98 });
    figuran(ctx, 'bapak-warung', -3.0, .9, Math.PI / 2, 'duduk', { y: .98 });
    figuran(ctx, 'mas-ojol', 2.9, 1.5, -.7, 'lambai', { y: .88 });

    return {
      lebar: { label: '🎬 Lebar', posisi: [11, 7.5, 17], target: [0, 2.2, 0], fov: 50 },
      mata: { label: '🚶 Setinggi mata', posisi: [1.2, 3.1, 13.5], target: [0, 2.4, -2], fov: 64 },
      dekat: { label: '👤 Dekat bangku', posisi: [5.2, 3.3, 6.6], target: [-.9, 2.2, -1.5], fov: 52 },
      atas: { label: '🦅 Dari atas', posisi: [0, 34, 16], target: [0, 0, 0], fov: 48 },
    };
  }

  // ---------- 3. Warung kopi / warteg ----------
  function bangunWarung(ctx) {
    tanahDasar(ctx, 150);
    jalanAspal(ctx, 6.4, 76, 0, 10.5, Math.PI / 2);
    rumahKampung(ctx, -14, -12, .55, { dinding: '#e2dcc8', atap: '#8a4a2c', aksen: 0x6b5a3a });
    rumahKampung(ctx, 14.5, -12.5, -.5, { dinding: '#d8e2ea', atap: '#7d4630', aksen: 0x4a5f74, parabola: true });
    rumahKampung(ctx, -16, 16, 2.6, { dinding: '#eed9c4', atap: '#b05a30', aksen: 0x96603a });
    pohon(ctx.grup, -9.5, -3, 1.2);
    pohon(ctx.grup, 10, 2, 1.0, 'palem');

    const g = new THREE.Group(); ctx.grup.add(g);
    const dinding = matDinding('#e9dfc6');
    const hijau = MAT(0x2e6b4a, .85);
    // badan warung: dinding belakang+samping, depan terbuka
    B(g, 11, .45, 7, 0, .22, -1, matBeton());
    B(g, 11, 4.1, .3, 0, 2.45, -4.35, dinding);
    B(g, .3, 4.1, 7, -5.35, 2.45, -1, dinding);
    B(g, .3, 4.1, 7, 5.35, 2.45, -1, dinding);
    B(g, 11.06, .9, .34, 0, .9, -4.35, matDinding('#9db89a'));
    // atap seng miring + spanduk
    const atap = B(g, 12.2, .12, 8.6, 0, 4.95, -.7, matSeng());
    atap.rotation.x = .13;
    for (const sx of [-5.1, 5.1]) CYL(g, .1, .12, 4.5, sx, 2.25, 2.6, matKayu('#6f5136'), { segmen: 10 });
    const spanduk = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 1.5),
      new THREE.MeshStandardMaterial({ roughness: .9, map: teksturTeks([
        { teks: 'WARUNG KOPI BU SARI', ukuran: 92 },
        { teks: 'Nasi Rames • Gorengan • Kopi • Indomie', ukuran: 46, tebal: false },
      ], { latar: '#f7f2df', warna: '#a83226', bingkai: '#2e6b4a', lebar: 1024, tinggi: 180 }) }));
    spanduk.position.set(0, 3.92, 2.72); g.add(spanduk);
    B(g, 9.8, 1.66, .08, 0, 3.92, 2.66, hijau);
    // etalase kaca lauk di depan kiri
    const etalase = new THREE.Group(); etalase.position.set(-2.6, 0, 1.35); g.add(etalase);
    B(etalase, 4.6, 1.05, 1.15, 0, .95, 0, matKayu('#7a5a3c'));
    B(etalase, 4.7, .09, 1.25, 0, 1.52, 0, MAT(0xd8d8d0, .5));
    const kacaMat = new THREE.MeshStandardMaterial({
      color: 0xcfe4ea, roughness: .12, metalness: 0, transparent: true, opacity: .32 });
    const kaca = B(etalase, 4.5, 1.15, 1.05, 0, 2.14, 0, kacaMat, { bayang: false });
    B(etalase, 4.7, .1, 1.25, 0, 2.76, 0, MAT(0x8a9298, .45));
    for (const sx of [-2.28, 2.28]) B(etalase, .09, 1.25, 1.15, sx, 2.14, 0, MAT(0x8a9298, .45));
    // piring lauk warna-warni di dalam etalase (2 tingkat)
    const lauk = [0xc96f3c, 0x8a5a2e, 0xd9a03c, 0x6b8a3c, 0xa83c2e, 0xe0c98a, 0x7a4a6b, 0xc98a5a];
    for (let tingkat = 0; tingkat < 2; tingkat++) {
      const y = 1.62 + tingkat * .58;
      B(etalase, 4.4, .05, .95, 0, y - .04, 0, MAT(0xe8e2d2, .6), { bayang: false });
      for (let i = 0; i < 6; i++) {
        const x = -1.85 + i * .74;
        CYL(etalase, .3, .22, .07, x, y, .05, MAT(0xf2ead8, .5), { segmen: 14, bayang: false });
        BOLA(etalase, .24, x, y + .1, .05, MAT(lauk[(i + tingkat * 3) % lauk.length], .95),
          { skalaY: .55, bayang: false });
      }
    }
    // toples kerupuk di atas etalase + meja
    for (const [x, z, y] of [[-4.4, 1.3, 2.85], [-3.6, 1.3, 2.85], [1.9, .6, 1.62]]) {
      CYL(g, .3, .3, .72, x, y + .36, z, kacaMat, { segmen: 16, bayang: false });
      for (let i = 0; i < 4; i++)
        BOLA(g, .19, x + Math.cos(i * 1.9) * .1, y + .18 + i * .15, z + Math.sin(i * 1.9) * .1,
          MAT(0xf0dfba, .95), { skalaY: .6, bayang: false });
      CYL(g, .32, .32, .07, x, y + .76, z, MAT(0xc94f3c, .6), { segmen: 16 });
    }
    // bangku panjang + meja pelanggan
    const kayu = matKayu('#8a6544');
    B(g, 5.6, .14, .85, -2.2, 1.02, 3.15, kayu);
    for (const x of [-4.7, -2.2, .3]) B(g, .15, .6, .7, x, .68, 3.15, matKayu('#6f5136'));
    B(g, 2.6, .12, 1.1, 2.9, 1.35, 1.7, kayu);
    for (const [x, z] of [[1.8, 1.3], [4.0, 1.3], [1.8, 2.1], [4.0, 2.1]])
      B(g, .12, .95, .12, x, .88, z, matKayu('#6f5136'));
    B(g, 2.6, .13, .7, 2.9, .95, 2.85, kayu);
    // piring + gelas kopi di meja
    for (const [x, z] of [[2.3, 1.6], [3.5, 1.85]]) {
      CYL(g, .3, .22, .06, x, 1.45, z, MAT(0xf2ead8, .5), { segmen: 14 });
      BOLA(g, .22, x, 1.55, z, MAT(0xf5efe0, .95), { skalaY: .6, bayang: false });
      CYL(g, .1, .08, .16, x + .45, 1.5, z - .25, kacaMat, { segmen: 12, bayang: false });
      CYL(g, .085, .085, .1, x + .45, 1.47, z - .25, MAT(0x2e1c10, .35), { segmen: 12, bayang: false });
    }
    // dapur belakang: kompor, panci, galon, kulkas, rak
    B(g, 3.4, 1.15, 1.1, 3.4, 1.0, -3.6, matBeton());
    for (const x of [2.7, 3.9]) {
      CYL(g, .3, .3, .1, x, 1.62, -3.6, MAT(0x2a2c30, .6), { segmen: 16 });
      CYL(g, .34, .3, .42, x, 1.88, -3.6, MAT(0xb9bec4, .35), { segmen: 16 });
      CYL(g, .36, .36, .06, x, 2.12, -3.6, MAT(0x9aa4ac, .35), { segmen: 16 });
    }
    CYL(g, .34, .38, 1.05, -4.6, .95, -3.5, MAT(0x3a7db8, .35), { segmen: 16 }); // galon
    CYL(g, .13, .2, .3, -4.6, 1.62, -3.5, MAT(0x3a7db8, .35), { segmen: 12 });
    taruhPack(ctx, 'restaurant', 'fridge_A_decorated', 4.9, -2.2, { w: 1.35, rot: Math.PI });
    taruhPack(ctx, 'restaurant', 'crate_tomatoes', -4.7, -.6, { h: .95, rot: .3 });
    taruhPack(ctx, 'restaurant', 'crate_carrots', -4.7, .55, { h: .95, rot: -.2 });
    // rak piring/gelas dinding belakang
    B(g, 3.2, .08, .55, -.8, 2.9, -4.0, kayu);
    for (let i = 0; i < 7; i++)
      CYL(g, .16, .13, .3, -2.1 + i * .44, 3.1, -4.0, MAT([0xf2ead8, 0xcfe0d2, 0xf0d9c4][i % 3], .5), { segmen: 12, bayang: false });
    // papan menu + kalender
    const menu = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.1),
      new THREE.MeshStandardMaterial({ roughness: .9, map: teksturTeks([
        { teks: 'MENU', ukuran: 64 }, { teks: 'Nasi Rames 12rb', ukuran: 42, tebal: false },
        { teks: 'Ayam Goreng 15rb', ukuran: 42, tebal: false }, { teks: 'Kopi Hitam 5rb', ukuran: 42, tebal: false },
        { teks: 'Gorengan 1rb', ukuran: 42, tebal: false }, { teks: 'Es Teh 4rb', ukuran: 42, tebal: false },
      ], { latar: '#fdfaf0', warna: '#33302a', bingkai: '#a83226', lebar: 420, tinggi: 520 }) }));
    menu.position.set(5.18, 2.6, -.6); menu.rotation.y = -Math.PI / 2; g.add(menu);
    // bohlam gantung dalam + luar
    CYL(g, .025, .025, .7, -1.5, 4.55, .4, MAT(0x333, .7), { segmen: 6 });
    bohlam(ctx, g, -1.5, 4.12, .4, 1.15, 16);
    CYL(g, .025, .025, .7, 2.8, 4.55, .8, MAT(0x333, .7), { segmen: 6 });
    bohlam(ctx, g, 2.8, 4.12, .8, 1.0, 15);
    potTanaman(ctx.grup, -6.2, 3.6, 1.1);
    potTanaman(ctx.grup, 6.3, 3.4, .95);
    motor(ctx.grup, 4.6, 5.6, .25, 0x3a7d3a);
    motor(ctx.grup, -5.4, 5.9, -.15, 0x8c2f2f);

    figuran(ctx, 'ibu-warung-hijab', -2.4, -.15, .1, 'idle');              // penjual berhijab di balik etalase
    figuran(ctx, 'mas-ojol', 2.45, 2.85, Math.PI, 'duduk', { y: .55 });   // duduk bangku meja
    figuran(ctx, 'bapak-warung', 3.55, 2.85, Math.PI + .25, 'duduk', { y: .55 });
    figuran(ctx, 'anak-smp', -3.4, 3.15, Math.PI, 'duduk', { y: .62 });   // bangku panjang
    figuran(ctx, 'pak-rt', -1.3, 4.6, -.5, 'idle');

    return {
      lebar: { label: '🎬 Lebar', posisi: [11, 8, 19], target: [0, 2, 0], fov: 50 },
      mata: { label: '🚶 Setinggi mata', posisi: [.6, 3.0, 15.5], target: [-.4, 2.3, -2], fov: 64 },
      dekat: { label: '👤 Dekat etalase', posisi: [-.4, 2.9, 6.8], target: [-2.7, 2.1, .6], fov: 52 },
      atas: { label: '🦅 Dari atas', posisi: [0, 36, 17], target: [0, 0, 0], fov: 48 },
    };
  }

  // ---------- 4. Dalam rumah lokal ----------
  function bangunDalamRumah(ctx) {
    const g = ctx.grup;
    const L = 15, D = 10.5, T = 4.6;
    // lantai keramik kotak-kotak
    const keramik = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const x2 = c.getContext('2d');
      x2.fillStyle = '#e8e0cc'; x2.fillRect(0, 0, 256, 256);
      x2.fillStyle = '#ddd2b8'; x2.fillRect(0, 0, 128, 128); x2.fillRect(128, 128, 128, 128);
      x2.strokeStyle = '#b8ab8e'; x2.lineWidth = 5;
      x2.strokeRect(0, 0, 128, 128); x2.strokeRect(128, 0, 128, 128);
      x2.strokeRect(0, 128, 128, 128); x2.strokeRect(128, 128, 128, 128);
      for (let i = 0; i < 1500; i++) {
        x2.fillStyle = Math.random() < .5 ? '#cbbd9c' : '#f2ead6';
        x2.globalAlpha = .25; x2.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
      }
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(7, 5);
      t.encoding = THREE.sRGBEncoding; return t;
    })();
    const lantai = new THREE.Mesh(new THREE.PlaneGeometry(L, D),
      new THREE.MeshStandardMaterial({ map: keramik, roughness: .55 }));
    lantai.rotation.x = -Math.PI / 2; lantai.receiveShadow = true; g.add(lantai);
    B(g, L + 1.2, .3, D + 1.2, 0, -.18, 0, matTanah(), { bayang: false });
    // dinding belakang + samping, depan terbuka (film set)
    const dinding = matDinding('#efe3c8');
    B(g, L, T, .26, 0, T / 2, -D / 2 - .13, dinding, { bayang: false });
    B(g, .26, T, D, -L / 2 - .13, T / 2, 0, matDinding('#e9dab8'), { bayang: false });
    B(g, .26, T, D, L / 2 + .13, T / 2, 0, matDinding('#e9dab8'), { bayang: false });
    B(g, L, 1.0, .07, 0, .5, -D / 2 + .04, matDinding('#c9b48c'), { bayang: false });
    B(g, L, .15, .34, 0, T - .08, -D / 2 - .1, matKayu('#8a6544'), { bayang: false });
    for (const x of [-5, 0, 5]) B(g, .3, .32, D - 1.6, x, T - .16, -.8, matKayu('#6f4a2e'));
    // sekat dapur kanan dengan lubang pintu
    B(g, .22, T, 3.4, 3.4, T / 2, -3.55, matDinding('#e9dab8'), { bayang: false });
    B(g, .22, 1.5, 2.2, 3.4, T - .75, -0.75, matDinding('#e9dab8'), { bayang: false });
    B(g, .3, 3.1, .18, 3.4, 1.55, -1.85, matKayu('#6f4a2e'));
    B(g, .3, 3.1, .18, 3.4, 1.55, .35, matKayu('#6f4a2e'));
    // jendela berteralis + gorden
    function jendelaRumah(x, w, h, y) {
      const z = -D / 2 + .03;
      B(g, w + .2, h + .2, .12, x, y, z, MAT(0xf2ead8, .85));
      jendelaKaca(ctx, g, w, h, x, y, z + .07);
      for (let i = -3; i <= 3; i++) B(g, .04, h, .04, x + i * w / 7, y, z + .12, MAT(0x3c4046, .6), { bayang: false });
      CYL(g, .035, .035, w + .8, x, y + h / 2 + .3, z + .3, matKayu('#6f4a2e'), { segmen: 8 }).rotation.z = Math.PI / 2;
      for (const sisi of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const t = CYL(g, .1, .12, h + .4, x + sisi * (w / 2 + .14) + (i - 1.5) * .11, y, z + .28,
            MAT(0xb8574a, 1), { segmen: 9 });
          t.scale.z = .55;
        }
      }
    }
    jendelaRumah(-4.6, 2.3, 2.3, 2.6);
    jendelaRumah(.9, 1.9, 2.1, 2.65);
    // foto keluarga + kalender + jam dinding
    function bingkaiFoto(x, y, w, h, gambar) {
      B(g, w + .14, h + .14, .07, x, y, -D / 2 + .06, matKayu('#5d3f24'));
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ map: gambar }));
      p.position.set(x, y, -D / 2 + .11); g.add(p);
    }
    const fotoKeluarga = (() => {
      const c = document.createElement('canvas'); c.width = 384; c.height = 256;
      const x2 = c.getContext('2d');
      x2.fillStyle = '#a8c8d8'; x2.fillRect(0, 0, 384, 256);
      x2.fillStyle = '#7a9a5c'; x2.fillRect(0, 190, 384, 66);
      const orang = [[90, '#3a5a8c', '#8c5a3a'], [160, '#c94f6b', '#a06a42'], [225, '#e8a13c', '#8c5a3a'], [290, '#4a7d5c', '#a06a42']];
      for (const [x, baju, kulit] of orang) {
        x2.fillStyle = kulit; x2.beginPath(); x2.arc(x, 105, 26, 0, 7); x2.fill();
        x2.fillStyle = '#2a2018'; x2.beginPath(); x2.arc(x, 92, 27, Math.PI, 0); x2.fill();
        x2.fillStyle = baju; x2.fillRect(x - 30, 132, 60, 72);
      }
      const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
    })();
    bingkaiFoto(-1.55, 3.15, 1.7, 1.15, fotoKeluarga);
    bingkaiFoto(-.15, 3.3, .85, .85, teksturTeks(['WISUDA'], { latar: '#e8eef4', warna: '#3a5a8c', ukuran: 52, lebar: 256, tinggi: 256 }));
    const kalender = new THREE.Mesh(new THREE.PlaneGeometry(.95, 1.35),
      new THREE.MeshStandardMaterial({ roughness: .95, map: teksturTeks([
        { teks: 'DESEMBER', ukuran: 54, warna: '#a83226' },
        { teks: '1  2  3  4  5  6  7', ukuran: 40, tebal: false },
        { teks: '8  9 10 11 12 13 14', ukuran: 40, tebal: false },
        { teks: '15 16 17 18 19 20 21', ukuran: 40, tebal: false },
        { teks: '22 23 24 25 26 27 28', ukuran: 40, tebal: false },
      ], { latar: '#fdfaf0', warna: '#33302a', lebar: 360, tinggi: 510 }) }));
    kalender.position.set(2.55, 3.0, -D / 2 + .09); g.add(kalender);
    const jam = CYL(g, .36, .36, .08, -6.6, 3.8, -D / 2 + .1, MAT(0xf2ead8, .6), { segmen: 24 });
    jam.rotation.x = Math.PI / 2;
    B(g, .05, .26, .03, -6.6, 3.9, -D / 2 + .16, MAT(0x333, .6), { bayang: false });
    B(g, .2, .05, .03, -6.52, 3.8, -D / 2 + .16, MAT(0x333, .6), { bayang: false });
    // ruang tamu: karpet, sofa, kursi kayu, meja, TV
    taruhPack(ctx, 'furniture', 'rug_oval_A', -2.6, .6, { w: 5.2 });
    taruhPack(ctx, 'furniture', 'couch_pillows', -2.7, -2.9, { h: 1.65 });
    taruhPack(ctx, 'furniture', 'armchair', .6, .2, { h: 1.55, rot: -.8 });
    taruhPack(ctx, 'furniture', 'table_low', -2.6, .1, { h: .78 });
    taruhPack(ctx, 'furniture', 'chair_A_wood', -5.6, -.4, { h: 1.35, rot: 2.2 });
    taruhPack(ctx, 'furniture', 'lamp_standing', -5.9, -3.4, { h: 2.7 });
    taruhPack(ctx, 'furniture', 'shelf_B_large_decorated', -7.0, 2.6, { w: 1.8, rot: Math.PI / 2 });
    // meja TV + TV LED menyala (layar berita canvas)
    B(g, 3.4, .85, .85, -2.6, .43, 3.6, matKayu('#7a5a3c'));
    B(g, 3.55, .1, .95, -2.6, .9, 3.6, matKayu('#8a6544'));
    const layarTV = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.55),
      new THREE.MeshBasicMaterial({ map: teksturTeks([
        { teks: 'BERITA KAMPUNG', ukuran: 64, warna: '#f5efe0' },
        { teks: 'Pos ronda RT 04 raih juara kebersihan', ukuran: 40, tebal: false, warna: '#cfe0f0' },
      ], { latar: '#1d3a5c', lebar: 768, tinggi: 440 }) }));
    layarTV.position.set(-2.6, 1.85, 3.32); layarTV.rotation.y = Math.PI; g.add(layarTV);
    B(g, 2.9, 1.75, .12, -2.6, 1.85, 3.42, MAT(0x1c1e22, .5));
    B(g, .5, .18, .3, -2.6, .98, 3.5, MAT(0x1c1e22, .5));
    // kipas angin berdiri berputar
    const kipas = new THREE.Group(); kipas.position.set(1.6, 0, 2.9); kipas.rotation.y = -.7; g.add(kipas);
    CYL(kipas, .42, .5, .12, 0, .06, 0, MAT(0xd8dcd8, .55), { segmen: 18 });
    CYL(kipas, .06, .06, 1.7, 0, .95, 0, MAT(0xb9bec4, .45), { segmen: 10 });
    const baling = new THREE.Group(); baling.position.set(0, 2.05, .12); kipas.add(baling);
    for (let i = 0; i < 3; i++) {
      const b = B(baling, .34, .78, .04, 0, .42, 0, MAT(0x9fc4d4, .5), { bayang: false });
      const wadah = new THREE.Group(); wadah.rotation.z = i * Math.PI * 2 / 3;
      baling.remove(b); wadah.add(b); baling.add(wadah);
    }
    BOLA(kipas, .14, 0, 2.05, .16, MAT(0xd8dcd8, .55), { bayang: false });
    const jeruji = new THREE.Mesh(new THREE.TorusGeometry(.82, .035, 8, 36), MAT(0x9aa0a0, .5));
    jeruji.position.set(0, 2.05, .2); kipas.add(jeruji);
    ctx.animasi.push((dt, t) => {
      baling.rotation.z -= dt * 22;
      kipas.rotation.y = -.7 + Math.sin(t * .55) * .55;
    });
    // sudut kamar kiri depan: kasur + lemari + bantal
    taruhPack(ctx, 'furniture', 'bed_single_A', -5.9, 3.6, { h: 1.3, rot: Math.PI / 2 });
    const lemari = new THREE.Group(); lemari.position.set(-6.9, 0, .9); lemari.rotation.y = Math.PI / 2; g.add(lemari);
    B(lemari, 2.2, 3.6, .85, 0, 1.8, 0, matKayu('#7a5233'));
    B(lemari, .95, 3.3, .07, -.53, 1.75, .46, matKayu('#8a6544'));
    B(lemari, .95, 3.3, .07, .53, 1.75, .46, matKayu('#8a6544'));
    BOLA(lemari, .055, -.12, 1.75, .54, MAT(0xc9a227, .4), { bayang: false });
    BOLA(lemari, .055, .12, 1.75, .54, MAT(0xc9a227, .4), { bayang: false });
    B(lemari, 1.6, .5, .6, 0, 3.85, 0, MAT(0x8a6a9a, .95)); // koper di atas lemari
    // dapur kanan: counter, kompor, wastafel, rak piring, kulkas
    B(g, 3.9, 1.15, 1.15, 5.5, .58, -4.55, matBeton());
    B(g, 4.0, .1, 1.25, 5.5, 1.2, -4.55, MAT(0xd8d2c2, .5));
    for (const x of [4.5, 5.5]) {
      CYL(g, .3, .3, .09, x, 1.3, -4.55, MAT(0x2a2c30, .6), { segmen: 16 });
      CYL(g, .33, .29, .4, x, 1.55, -4.55, MAT(0xb9bec4, .35), { segmen: 16 });
    }
    B(g, 1.1, .16, .8, 6.7, 1.22, -4.55, MAT(0x8a9298, .4));       // wastafel
    CYL(g, .04, .04, .55, 6.7, 1.55, -4.9, MAT(0xb9bec4, .35), { segmen: 8 });
    const keran = CYL(g, .035, .035, .45, 6.7, 1.82, -4.72, MAT(0xb9bec4, .35), { segmen: 8 });
    keran.rotation.x = Math.PI / 2.4;
    B(g, 3.4, .08, .6, 5.5, 2.75, -4.85, matKayu('#8a6544'));        // rak piring
    for (let i = 0; i < 8; i++) {
      const p = CYL(g, .2, .2, .05, 4.15 + i * .4, 2.98, -4.85, MAT(0xf2ead8, .5), { segmen: 14, bayang: false });
      p.rotation.x = 1.25;
    }
    taruhPack(ctx, 'restaurant', 'fridge_A_decorated', 6.9, -2.6, { w: 1.4, rot: Math.PI });
    taruhPack(ctx, 'restaurant', 'table_round_A', 5.6, .9, { h: .95 });
    taruhPack(ctx, 'restaurant', 'chair_A', 4.5, .9, { h: 1.35, rot: Math.PI / 2 });
    taruhPack(ctx, 'restaurant', 'chair_B', 6.7, .9, { h: 1.35, rot: -Math.PI / 2 });
    CYL(g, .3, .34, .95, 4.1, .48, -3.3, MAT(0x3a7db8, .35), { segmen: 16 }); // galon dapur
    // lampu gantung ruang tamu + dapur
    CYL(g, .025, .025, .95, -2.4, T - .5, .2, MAT(0x333, .7), { segmen: 6 });
    bohlam(ctx, g, -2.4, T - 1.08, .2, 1.3, 17);
    CYL(g, .025, .025, .8, 5.5, T - .42, -3.2, MAT(0x333, .7), { segmen: 6 });
    bohlam(ctx, g, 5.5, T - .92, -3.2, 1.0, 14);

    figuran(ctx, 'bapak-kantor', -3.5, -2.75, .15, 'duduk', { y: .62 });
    figuran(ctx, 'nenek-kebaya', -1.7, -2.75, -.2, 'duduk', { y: .62 });
    figuran(ctx, 'anak-sd', -2.5, .95, Math.PI - .3, 'duduk', { y: -.32 });
    figuran(ctx, 'ibu-kerudung', 5.0, -3.55, Math.PI, 'idle');
    figuran(ctx, 'ibu-daster', 5.6, 2.1, -.6, 'idle');

    return {
      lebar: { label: '🎬 Lebar', posisi: [0, 4.1, 11.8], target: [0, 1.6, -2], fov: 54 },
      mata: { label: '🚶 Setinggi mata', posisi: [2.2, 3.0, 8.6], target: [-2.8, 2.0, -3], fov: 62 },
      dekat: { label: '👤 Dekat sofa', posisi: [-.2, 2.9, 2.6], target: [-2.9, 1.9, -2.8], fov: 50 },
      atas: { label: '🦅 Dari atas', posisi: [0, 17, 9], target: [0, 0, -.5], fov: 50 },
    };
  }

  // ---------- 5. Mushola kecil ----------
  function bangunMushola(ctx) {
    tanahDasar(ctx, 150);
    jalanAspal(ctx, 6.4, 72, 0, 11.5, Math.PI / 2);
    rumahKampung(ctx, -14.5, -11, .6, { dinding: '#e8d9b8', atap: '#a8542f', aksen: 0x7a4a32 });
    rumahKampung(ctx, 14.5, -11.5, -.55, { dinding: '#cfe0d2', atap: '#8c4a34', aksen: 0x4a6b52, parabola: true });
    pohon(ctx.grup, -9, 1, 1.3);
    pohon(ctx.grup, 9.5, -2, 1.05, 'palem');
    pohon(ctx.grup, -12, -5, 1.0);

    const g = new THREE.Group(); ctx.grup.add(g);
    const putih = matDinding('#f2f0e4');
    const hijau = MAT(0x2e7d5c, .8);
    const hijauTua = MAT(0x1f5c42, .8);
    // halaman paving
    B(g, 15, .14, 9, 0, .07, 4.6, matBeton(), { bayang: false });
    B(g, 3.2, .16, 4.5, 0, .08, 8.2, matBeton(), { bayang: false });
    // badan mushola
    B(g, 10.5, .5, 8, 0, .25, -1.5, matBeton());
    B(g, 10, 4.3, 7.5, 0, 2.65, -1.5, putih);
    B(g, 10.06, 1.05, 7.56, 0, 1.0, -1.5, matDinding('#bcd4c2'));
    B(g, 10.3, .34, 7.8, 0, 4.95, -1.5, hijau);
    // atap tumpang dua + kubah kecil
    atapPelana(g, 11.6, 8.8, 1.7, 0, 5.1, -1.5,
      MAT(0xffffff, .9, teksturGenteng('#3a7d5c', '#2c6347')), { matBubungan: hijauTua });
    B(g, 5.6, .85, 4.6, 0, 7.15, -1.5, putih);
    atapPelana(g, 6.8, 5.8, 1.35, 0, 7.55, -1.5,
      MAT(0xffffff, .9, teksturGenteng('#3a7d5c', '#2c6347')), { matBubungan: hijauTua });
    CYL(g, .85, 1.05, .7, 0, 9.15, -1.5, hijau, { segmen: 18 });
    const kubah = BOLA(g, 1.02, 0, 9.55, -1.5, MAT(0x35a06e, .45), { segmen: 22 });
    kubah.scale.y = 1.18;
    CYL(g, .05, .05, .85, 0, 10.95, -1.5, MAT(0xc9a227, .4), { segmen: 8 });
    BOLA(g, .17, 0, 11.45, -1.5, MAT(0xc9a227, .4), { segmen: 12 });
    // menara kecil + speaker corong
    const menara = new THREE.Group(); menara.position.set(6.6, 0, 1.8); g.add(menara);
    B(menara, 1.5, 7.6, 1.5, 0, 3.8, 0, putih);
    B(menara, 1.56, 1.0, 1.56, 0, .95, 0, matDinding('#bcd4c2'));
    B(menara, 1.9, .3, 1.9, 0, 7.75, 0, hijau);
    atapPelana(menara, 2.3, 2.3, 1.15, 0, 7.9, 0,
      MAT(0xffffff, .9, teksturGenteng('#3a7d5c', '#2c6347')), { matBubungan: hijauTua });
    for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const sp = CYL(menara, .42, .13, .65, Math.sin(a) * .95, 7.15, Math.cos(a) * .95,
        MAT(0xd8dcd8, .5), { segmen: 14 });
      sp.rotation.order = 'YXZ'; sp.rotation.y = a; sp.rotation.x = Math.PI / 2.25;
    }
    jendelaKaca(ctx, menara, .7, 1.1, 0, 5.6, .77);
    // teras depan + tiang + atap teras
    B(g, 10.5, .4, 2.6, 0, .42, 3.55, matBeton());
    for (const x of [-4.6, -1.55, 1.55, 4.6])
      CYL(g, .12, .14, 3.4, x, 2.3, 4.6, hijauTua, { segmen: 10 });
    const atapTeras = B(g, 11.4, .14, 3.6, 0, 4.18, 3.6, matSeng());
    atapTeras.rotation.x = .12;
    // pintu terbuka lebar + sajadah tergelar di dalam
    B(g, 3.3, 3.3, .18, 0, 2.15, 2.28, hijauTua);
    const dalam = B(g, 3.0, 3.05, .1, 0, 2.05, 2.2, MAT(0x2c3a30, .95), { bayang: false });
    const pintuKiri = B(g, 1.45, 3.0, .1, -2.15, 2.05, 2.75, matKayu('#5d7a52'));
    pintuKiri.rotation.y = -.85;
    const pintuKanan = B(g, 1.45, 3.0, .1, 2.15, 2.05, 2.75, matKayu('#5d7a52'));
    pintuKanan.rotation.y = .85;
    const sajadahTex = (warna, pinggir) => {
      const c = document.createElement('canvas'); c.width = 128; c.height = 192;
      const x2 = c.getContext('2d');
      x2.fillStyle = warna; x2.fillRect(0, 0, 128, 192);
      x2.strokeStyle = pinggir; x2.lineWidth = 8; x2.strokeRect(6, 6, 116, 180);
      x2.beginPath(); x2.moveTo(24, 160); x2.lineTo(64, 34); x2.lineTo(104, 160); x2.stroke();
      const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
    };
    const warnaSajadah = [['#7d2e35', '#e8d9a0'], ['#2e5d7d', '#d9e8f0'], ['#2e6b4a', '#e8d9a0'], ['#6b4a7d', '#e8d9f0']];
    for (let baris = 0; baris < 2; baris++) {
      for (let i = 0; i < 4; i++) {
        const [w, p] = warnaSajadah[(i + baris) % 4];
        const s = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.85),
          new THREE.MeshStandardMaterial({ map: sajadahTex(w, p), roughness: 1 }));
        s.rotation.x = -Math.PI / 2;
        s.position.set(-2.7 + i * 1.8, .645 + baris * .012, 3.35 + baris * 1.15);
        s.receiveShadow = true; g.add(s);
      }
    }
    // karpet hijau lantai dalam terlihat dari pintu
    const karpet = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 6.6),
      MAT(0xffffff, 1, teksturNoise('#2e6b4a', ['#26593d', '#357a54'], 8)));
    karpet.rotation.x = -Math.PI / 2; karpet.position.set(0, .53, -1.5);
    karpet.receiveShadow = true; g.add(karpet);
    // jendela lengkung samping/depan
    for (const x of [-3.6, 3.6]) {
      B(g, 1.5, 2.5, .14, x, 2.7, 2.28, hijau);
      jendelaKaca(ctx, g, 1.25, 2.25, x, 2.7, 2.37);
      const lengkung = CYL(g, .63, .63, .14, x, 3.95, 2.3, hijau, { segmen: 18 });
      lengkung.rotation.x = Math.PI / 2;
      for (let i = -1; i <= 1; i++) B(g, .05, 2.25, .05, x + i * .42, 2.7, 2.42, MAT(0x2c4a3a, .6), { bayang: false });
    }
    // papan nama + pengumuman
    const papanNama = new THREE.Mesh(new THREE.PlaneGeometry(5.2, .95),
      new THREE.MeshStandardMaterial({ roughness: .9, map: teksturTeks(['MUSHOLA AL-IKHLAS'],
        { latar: '#1f5c42', warna: '#f5efe0', ukuran: 84, lebar: 768, tinggi: 140 }) }));
    papanNama.position.set(0, 3.52, 5.02); g.add(papanNama);
    const pengumuman = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.45),
      new THREE.MeshStandardMaterial({ roughness: .9, map: teksturTeks([
        { teks: 'PENGUMUMAN', ukuran: 52, warna: '#1f5c42' },
        { teks: 'Pengajian Jumat ba’da Maghrib', ukuran: 38, tebal: false },
        { teks: 'Jadwal imam lihat papan', ukuran: 38, tebal: false },
      ], { latar: '#fdfaf0', warna: '#33302a', bingkai: '#1f5c42', lebar: 460, tinggi: 350 }) }));
    pengumuman.position.set(-4.35, 2.3, 2.42); g.add(pengumuman);
    // tempat wudhu samping kiri: bak + keran berjejer + bangku
    const wudhu = new THREE.Group(); wudhu.position.set(-7.3, 0, .6); g.add(wudhu);
    B(wudhu, 1.1, 1.5, 5.2, 0, .75, 0, matBeton());
    B(wudhu, 1.3, .18, 5.4, 0, 1.58, 0, matBeton());
    B(wudhu, .85, .55, 4.6, .95, .28, 0, matBeton());
    for (let i = 0; i < 4; i++) {
      const z = -1.8 + i * 1.2;
      CYL(wudhu, .045, .045, .5, .62, 1.35, z, MAT(0xb9bec4, .35), { segmen: 8 }).rotation.z = Math.PI / 2.3;
      BOLA(wudhu, .07, .48, 1.5, z, MAT(0xc94f3c, .55), { bayang: false });
    }
    const atapWudhu = B(wudhu, 2.6, .1, 5.8, .3, 3.15, 0, matSeng());
    atapWudhu.rotation.z = .1;
    for (const z of [-2.5, 2.5]) CYL(wudhu, .07, .08, 3.1, 1.35, 1.55, z, hijauTua, { segmen: 9 });
    // bedug di sudut teras
    const bedug = new THREE.Group(); bedug.position.set(4.15, .62, 3.7); bedug.rotation.y = -.35; g.add(bedug);
    for (const sx of [-.75, .75]) {
      B(bedug, .14, .95, .9, sx, .48, 0, matKayu('#6f5136'));
    }
    const badanBedug = CYL(bedug, .52, .52, 1.85, 0, 1.05, 0, matKayu('#7a4a2a'), { segmen: 20 });
    badanBedug.rotation.z = Math.PI / 2;
    for (const sx of [-.94, .94]) {
      const kulit = CYL(bedug, .5, .5, .06, sx, 1.05, 0, MAT(0xe8dcc2, .95), { segmen: 20 });
      kulit.rotation.z = Math.PI / 2;
    }
    const pemukulB = CYL(bedug, .04, .05, .8, 1.15, .75, .35, matKayu('#a87c50'), { segmen: 8 });
    pemukulB.rotation.z = .7;
    // lampu teras + halaman
    CYL(g, .025, .025, .6, 0, 4.0, 4.2, MAT(0x333, .7), { segmen: 6 });
    bohlam(ctx, g, 0, 3.62, 4.2, 1.15, 16);
    bohlam(ctx, g, -4.4, 3.5, 4.55, .7, 12);
    bohlam(ctx, g, 4.4, 3.5, 4.55, .7, 12);
    pagar(ctx.grup, -5.6, 8.6, 7.5, 0, 0x5d7a63);
    pagar(ctx.grup, 5.6, 8.6, 7.5, 0, 0x5d7a63);
    potTanaman(ctx.grup, -3.2, 7.6, 1.05);
    potTanaman(ctx.grup, 3.2, 7.6, 1.05);
    motor(ctx.grup, 7.6, 6.4, -.4, 0x2e4a6b);
    motor(ctx.grup, -7.8, 6.8, .3, 0x3c3c40);

    figuran(ctx, 'pak-rt', -1.6, 4.9, .3, 'idle', { y: .62 });
    figuran(ctx, 'kakek-sarung', .4, 5.1, -.15, 'idle', { y: .62 });
    figuran(ctx, 'bapak-ronda', 2.2, 4.8, -.45, 'lambai', { y: .62 });
    figuran(ctx, 'anak-sd', -3.4, 6.6, .8, 'jalan',
      { jalan: { awal: [-3.4, 6.6], akhir: [3.6, 6.9], kecepatan: 1.9 } });
    figuran(ctx, 'petani-lokal', -6.1, .6, Math.PI / 2, 'idle');

    return {
      lebar: { label: '🎬 Lebar', posisi: [12, 9, 22], target: [0, 3, 0], fov: 50 },
      mata: { label: '🚶 Setinggi mata', posisi: [.5, 3.1, 16.5], target: [0, 3.2, -2], fov: 62 },
      dekat: { label: '👤 Dekat teras', posisi: [4.6, 3.2, 10.5], target: [.2, 2.4, 3.4], fov: 52 },
      atas: { label: '🦅 Dari atas', posisi: [0, 38, 18], target: [0, 0, 0], fov: 48 },
    };
  }

  // ---------- 6. Bengkel / tambal ban ----------
  function bangunBengkel(ctx) {
    tanahDasar(ctx, 150);
    jalanAspal(ctx, 6.4, 76, 0, 10.5, Math.PI / 2);
    rumahKampung(ctx, -14.5, -12, .55, { dinding: '#e8d9b8', atap: '#a8542f', aksen: 0x7a4a32 });
    rumahKampung(ctx, 14.5, -12.5, -.5, { dinding: '#d8e2ea', atap: '#7d4630', aksen: 0x4a5f74, parabola: true });
    pohon(ctx.grup, -9.8, -2, 1.2);
    pohon(ctx.grup, 10, 1, 1.0, 'palem');

    const g = new THREE.Group(); ctx.grup.add(g);
    const baja = MAT(0x3c4652, .55);
    // lantai beton bengkel (bercak oli) + dinding belakang & samping separuh
    B(g, 13, .24, 9, 0, .12, -.5, matBeton(), { bayang: false });
    for (const [x, z, r] of [[-2.2, 1.9, .85], [3.1, .4, .65], [.4, -2.6, .55]]) {
      const oli = CYL(g, r, r, .03, x, .26, z, MAT(0x24262a, .35), { segmen: 18, bayang: false });
      oli.scale.z = .72;
    }
    B(g, 13, 4.4, .3, 0, 2.2, -4.85, matDinding('#d9cdb2'));
    B(g, 13.06, 1.0, .34, 0, .75, -4.85, matDinding('#8a9a8a'));
    for (const sisi of [-1, 1]) B(g, .3, 4.4, 4.6, sisi * 6.35, 2.2, -2.7, matDinding('#d9cdb2'));
    for (const x of [-4.2, 4.2]) { // ventilasi/jendela tinggi dinding belakang
      B(g, 1.7, 1.0, .1, x, 3.55, -4.66, MAT(0xf2ead8, .85));
      jendelaKaca(ctx, g, 1.5, .82, x, 3.55, -4.6);
    }
    // tiang baja depan terbuka + balok + atap seng miring
    for (const x of [-6.1, -2.05, 2.05, 6.1])
      B(g, .24, 4.6, .24, x, 2.3, 3.7, baja);
    B(g, 13, .34, .28, 0, 4.62, 3.7, baja);
    const atap = B(g, 13.9, .12, 10.3, 0, 5.08, -.4, matSeng());
    atap.rotation.x = .1;
    for (const x of [-5.4, -2.7, 0, 2.7, 5.4]) {
      const rangka = B(g, .13, .13, 9.6, x, 4.86, -.4, baja, { bayang: false });
      rangka.rotation.x = .1;
    }
    // papan nama utama di atas atap depan
    for (const x of [-3.4, 3.4]) B(g, .14, 1.1, .14, x, 4.95, 4.35, baja);
    papan(g, 8.8, 1.4, 0, 5.85, 4.42, [
      { teks: 'TAMBAL BAN', ukuran: 118 },
      { teks: 'BENGKEL MOTOR • SERVIS • GANTI OLI • TUBELESS', ukuran: 44, tebal: false },
    ], { tekstur: { latar: '#f7f2df', warna: '#a83226', bingkai: '#2e4a6b', lebar: 1024, tinggi: 168 },
      warnaBelakang: 0x2e4a6b });
    papan(g, 1.9, 1.35, -5.15, 2.25, 3.86, [
      { teks: 'SERVIS 35RB', ukuran: 52 }, { teks: 'TAMBAL 15RB', ukuran: 52 },
      { teks: 'GANTI OLI', ukuran: 52 },
    ], { tekstur: { latar: '#fdfaf0', warna: '#33302a', bingkai: '#a83226', lebar: 380, tinggi: 270 } });
    // motor sedang diservis di tengah-kiri + dongkrak, toolbox, roda lepas
    motor(g, -2.3, .6, .5, 0x8c2f2f);
    B(g, .55, .42, .55, -2.45, .45, .35, MAT(0xc94f3c, .6));
    B(g, .85, .42, .45, -1.15, .45, 1.55, MAT(0xc22e2e, .55));
    B(g, .7, .1, .34, -1.15, .71, 1.55, MAT(0x8c1f1f, .55));
    const rodaLepas = new THREE.Mesh(new THREE.TorusGeometry(.36, .13, 10, 22), MAT(0x22242a, .95));
    rodaLepas.position.set(-3.65, .55, 1.7); rodaLepas.rotation.y = .5;
    rodaLepas.castShadow = true; g.add(rodaLepas);
    CYL(g, .3, .34, .5, -.5, .49, .1, MAT(0x2a2c30, .7), { segmen: 14 }); // ember oli bekas
    motor(g, 3.2, -.8, -.35, 0x2e4a6b); // motor kedua menunggu dibongkar
    // tumpukan ban + kompresor angin + selang
    tumpukBan(g, -5.35, -3.55, 4);
    tumpukBan(g, -4.25, -3.85, 3);
    tumpukBan(g, 5.6, 2.55, 3);
    const kompresor = new THREE.Group(); kompresor.position.set(4.6, 0, -3.5); g.add(kompresor);
    const tangki = CYL(kompresor, .42, .42, 1.7, 0, .68, 0, MAT(0x2456a6, .45), { segmen: 18 });
    tangki.rotation.z = Math.PI / 2;
    B(kompresor, .72, .5, .55, -.25, 1.32, 0, MAT(0x3c4046, .55));
    CYL(kompresor, .2, .2, .16, .45, 1.28, 0, MAT(0x22242a, .7), { segmen: 14 }).rotation.x = Math.PI / 2;
    for (const sx of [-.62, .62]) {
      const rodaK = CYL(kompresor, .21, .21, .1, sx, .21, .3, MAT(0x22242a, .85), { segmen: 14 });
      rodaK.rotation.x = Math.PI / 2;
      B(kompresor, .12, .42, .12, sx, .42, -.28, baja);
    }
    const selang = new THREE.Mesh(new THREE.TorusGeometry(.42, .045, 8, 26), MAT(0xc94f3c, .7));
    selang.position.set(5.95, 2.5, -4.55); selang.castShadow = true; g.add(selang);
    kabel(g, new THREE.Vector3(4.9, 1.35, -3.5), new THREE.Vector3(5.95, 2.15, -4.5), .35);
    // meja kerja belakang + ragum + perkakas
    B(g, 3.3, .14, 1.0, 1.8, 1.32, -4.15, matKayu('#7a5a3c'));
    for (const [x, z] of [[.35, -4.5], [3.25, -4.5], [.35, -3.8], [3.25, -3.8]])
      B(g, .13, 1.1, .13, x, .79, z, baja);
    B(g, .5, .42, .4, .85, 1.6, -4.2, MAT(0x2e6b4a, .5)); // ragum
    for (let i = 0; i < 5; i++)
      B(g, .5, .06, .1, 1.6 + i * .38, 1.43, -4.05 + (i % 2) * .22, MAT(0xb9bec4, .35), { bayang: false, rotY: i * .5 });
    CYL(g, .16, .2, .55, 3.15, 1.67, -4.3, MAT(0xe8a13c, .6), { segmen: 12 }); // jeriken
    // rak oli dinding belakang kiri
    const rakOli = new THREE.Group(); rakOli.position.set(-2.8, 0, -4.35); g.add(rakOli);
    for (let tingkat = 0; tingkat < 3; tingkat++) {
      const y = .75 + tingkat * .72;
      B(rakOli, 3.0, .08, .62, 0, y, 0, baja);
      for (let i = 0; i < 7; i++)
        B(rakOli, .3, .52, .34, -1.28 + i * .43, y + .3, 0,
          MAT([0xe8a13c, 0x2456a6, 0xc22e2e, 0x2e7d5c][(i + tingkat) % 4], .6), { bayang: false });
    }
    for (const sx of [-1.48, 1.48]) B(rakOli, .09, 2.3, .62, sx, 1.35, 0, baja);
    // drum oli samping kiri + bangku tunggu pelanggan
    for (const [x, z, w] of [[-5.75, -.95, 0x2e6b8c], [-5.7, .15, 0x8c5a2e]]) {
      CYL(g, .42, .42, 1.15, x, .82, z, MAT(w, .6), { segmen: 16 });
      CYL(g, .44, .44, .09, x, 1.18, z, MAT(0x3c4046, .6), { segmen: 16, bayang: false });
    }
    bangkuPanjang(g, -4.3, 2.9, 0, 2.7, 0x7a5a3c, .24);
    B(g, .8, .09, .6, -2.65, 1.0, 2.9, matKayu('#8a6544'));
    CYL(g, .1, .08, .16, -2.65, 1.13, 2.9, MAT(0xf2ead8, .5), { segmen: 12, bayang: false });
    // lampu kerja gantung + lampu depan
    CYL(g, .025, .025, .75, -2.3, 4.55, .6, MAT(0x333, .7), { segmen: 6 });
    bohlam(ctx, g, -2.3, 4.1, .6, 1.2, 16);
    CYL(g, .025, .025, .75, 3.0, 4.55, -1.5, MAT(0x333, .7), { segmen: 6 });
    bohlam(ctx, g, 3.0, 4.1, -1.5, 1.0, 15);
    bohlam(ctx, g, 0, 4.32, 4.05, .85, 14);
    potTanaman(ctx.grup, -6.9, 4.7, 1);
    potTanaman(ctx.grup, 6.9, 4.6, .9);
    motor(ctx.grup, 4.9, 5.7, .2, 0x3a7d3a);
    motor(ctx.grup, -5.7, 6.0, -.15, 0x3c3c40);

    figuran(ctx, 'mekanik', -1.15, 1.85, -2.35, 'idle');
    figuran(ctx, 'mas-ojol', -4.5, 2.9, .15, 'duduk', { y: .79 });
    figuran(ctx, 'bapak-ronda', 1.7, 3.3, -.55, 'idle');
    figuran(ctx, 'anak-smp', -6.5, 7.7, Math.PI / 2, 'jalan',
      { jalan: { awal: [-6.5, 7.7], akhir: [6.5, 7.7], kecepatan: 1.9 } });

    return {
      lebar: { label: '🎬 Lebar', posisi: [11, 8, 19], target: [0, 2.2, 0], fov: 50 },
      mata: { label: '🚶 Setinggi mata', posisi: [.6, 3.0, 15.5], target: [-.4, 2.4, -2], fov: 64 },
      dekat: { label: '👤 Dekat motor servis', posisi: [.8, 2.9, 6.4], target: [-2.3, 1.6, .4], fov: 52 },
      atas: { label: '🦅 Dari atas', posisi: [0, 36, 17], target: [0, 0, 0], fov: 48 },
    };
  }

  // ---------- 7. Minimarket ----------
  function bangunMinimarket(ctx) {
    tanahDasar(ctx, 150);
    jalanAspal(ctx, 6.4, 76, 0, 10.5, Math.PI / 2);
    rumahKampung(ctx, -14.5, -12, .55, { dinding: '#eed9c4', atap: '#b05a30', aksen: 0x96603a });
    rumahKampung(ctx, 14.5, -12.5, -.5, { dinding: '#cfe0d2', atap: '#8c4a34', aksen: 0x4a6b52, parabola: true });
    pohon(ctx.grup, -9.8, -2, 1.15);
    pohon(ctx.grup, 10, 0, 1.0, 'palem');

    const g = new THREE.Group(); ctx.grup.add(g);
    const biru = MAT(0x2456a6, .7), kuning = MAT(0xf2c230, .7);
    const aluminium = MAT(0x9aa4ac, .4);
    const kacaMat = new THREE.MeshStandardMaterial({
      color: 0xcfe4ea, roughness: .12, metalness: 0, transparent: true, opacity: .3 });
    // area parkir beton + garis parkir motor
    B(g, 14.5, .16, 5.4, 0, .08, 5.0, matBeton(), { bayang: false });
    for (const x of [-5.6, -3.85, 3.55, 5.3])
      B(g, .14, .03, 2.6, x, .18, 5.9, MAT(0xf2ead8, .85), { bayang: false });
    // badan bangunan: lantai, dinding belakang & samping, header depan
    B(g, 12.4, .3, 7.4, 0, .15, -1.2, matBeton());
    B(g, 12.4, 4.6, .3, 0, 2.45, -4.75, matDinding('#eef0ea'));
    for (const sisi of [-1, 1]) B(g, .3, 4.6, 7.4, sisi * 6.05, 2.45, -1.2, matDinding('#eef0ea'));
    B(g, 12.4, 1.5, .3, 0, 3.98, 2.35, biru);
    B(g, 12.46, .3, .34, 0, 3.18, 2.35, kuning);
    B(g, 13.1, .28, 8.3, 0, 4.88, -1.2, matSeng());
    papan(g, 10.6, 1.28, 0, 4.02, 2.56, [
      { teks: 'MINIMARKET BERKAH', ukuran: 104 },
      { teks: 'Kebutuhan Harian • Buka Setiap Hari 07.00–22.00', ukuran: 42, tebal: false },
    ], { tekstur: { latar: '#2456a6', warna: '#ffffff', lebar: 1024, tinggi: 140 },
      warnaBelakang: 0x1a3f7a });
    // etalase kaca depan kiri-kanan, pintu geser kaca di tengah
    for (const sisi of [-1, 1]) {
      const kaca = B(g, 4.8, 2.75, .07, sisi * 3.5, 1.72, 2.35, kacaMat, { bayang: false });
      kaca.receiveShadow = false;
      B(g, 4.9, .16, .14, sisi * 3.5, .38, 2.35, aluminium);
      B(g, 4.9, .14, .14, sisi * 3.5, 3.06, 2.35, aluminium);
      for (let i = 0; i <= 3; i++)
        B(g, .11, 2.75, .12, sisi * (1.15 + i * 1.58), 1.72, 2.35, aluminium, { bayang: false });
    }
    for (const sisi of [-1, 1]) { // daun pintu geser
      B(g, 1.08, 2.72, .06, sisi * .56, 1.7, 2.35 + sisi * .07, kacaMat, { bayang: false });
      B(g, .09, 2.72, .1, sisi * 1.08, 1.7, 2.35 + sisi * .07, aluminium, { bayang: false });
      B(g, .07, .85, .09, sisi * .14, 1.55, 2.48, aluminium, { bayang: false });
    }
    papan(g, 1.75, 1.5, -4.35, 1.95, 2.47, [
      { teks: 'PROMO', ukuran: 84, warna: '#c22e2e' },
      { teks: 'BELI 2', ukuran: 72 }, { teks: 'GRATIS 1', ukuran: 72 },
    ], { tekstur: { latar: '#fdf6d8', warna: '#2456a6', bingkai: '#c22e2e', lebar: 360, tinggi: 310 },
      belakang: false });
    papan(g, 1.75, 1.1, 4.5, 2.15, 2.47, [
      { teks: 'BUKA', ukuran: 76 }, { teks: '07.00–22.00', ukuran: 58 },
    ], { tekstur: { latar: '#ffffff', warna: '#2456a6', bingkai: '#2456a6', lebar: 380, tinggi: 240 },
      belakang: false });
    // interior: rak gondola lorong + rak dinding belakang
    rakGondola(g, -3.7, -1.6, Math.PI / 2, 4.6);
    rakGondola(g, 3.7, -2.2, Math.PI / 2, 3.4);
    rakGondola(g, 0, -2.8, Math.PI / 2, 2.2);
    rakGondola(g, -2.5, -4.3, 0, 5.0);
    // kulkas minuman dinding kiri (kaca menyala malam) + freezer kanan
    B(g, .95, 2.5, 2.7, -5.5, 1.55, -.5, MAT(0xd8e2e8, .45));
    jendelaKaca(ctx, g, 2.3, 1.95, -5.0, 1.7, -.5, Math.PI / 2);
    for (let i = 0; i < 6; i++)
      CYL(g, .11, .11, .5, -5.06, 1.05 + (i % 2) * .85, -1.45 + Math.floor(i / 2) * .95,
        MAT([0xc94f3c, 0x3a7db8, 0xe8a13c][i % 3], .5), { segmen: 10, bayang: false });
    B(g, 1.05, 1.15, 2.1, 5.45, .88, -.8, MAT(0xe8eef2, .45));
    B(g, 1.1, .12, 2.15, 5.45, 1.5, -.8, kacaMat, { bayang: false });
    papan(g, 1.7, .55, 5.45, 1.05, .32, [{ teks: 'ES KRIM', ukuran: 64 }],
      { tekstur: { latar: '#cfe8f5', warna: '#2456a6', lebar: 340, tinggi: 110 }, belakang: false });
    // kasir kanan depan: counter, monitor, rak permen, keranjang belanja
    B(g, 2.7, 1.12, 1.05, 4.1, .86, 1.35, MAT(0xeef0ea, .7));
    B(g, 2.8, .1, 1.15, 4.1, 1.47, 1.35, biru);
    B(g, .85, .62, .08, 3.55, 2.0, 1.05, MAT(0x1c1e22, .5)).rotation.x = -.12;
    B(g, .5, .32, .42, 4.65, 1.68, 1.3, MAT(0x3c4046, .55));
    B(g, 1.5, .75, .4, 4.1, .68, 2.05, MAT(0xf2c230, .7)); // rak permen depan kasir
    for (let i = 0; i < 4; i++)
      B(g, .28, .3, .12, 3.6 + i * .34, .95, 2.28, MAT([0xc94f3c, 0x4a9a5c, 0xe8a13c, 0x9a5ab8][i], .8),
        { bayang: false });
    for (let i = 0; i < 3; i++) { // tumpukan keranjang belanja dekat pintu
      B(g, .78, .34, .58, 1.75, .5 + i * .3, 1.85, MAT(0x2456a6, .65));
      B(g, .84, .07, .64, 1.75, .68 + i * .3, 1.85, MAT(0x1a3f7a, .65), { bayang: false });
    }
    // AC outdoor samping + lampu interior & parkir
    B(g, .4, .95, 1.25, 6.45, 2.6, -3.2, MAT(0xd8dcd8, .6));
    CYL(g, .36, .36, .06, 6.68, 2.6, -3.2, MAT(0x9aa0a0, .6), { segmen: 16 }).rotation.z = Math.PI / 2;
    bohlam(ctx, g, -3.0, 3.95, -1.4, 1.1, 15);
    bohlam(ctx, g, 3.0, 3.95, -1.4, 1.1, 15);
    CYL(ctx.grup, .07, .09, 4.6, -6.9, 2.3, 6.6, MAT(0x4a5058, .6), { segmen: 10 });
    B(ctx.grup, 1.25, .09, .09, -6.35, 4.58, 6.6, MAT(0x4a5058, .6));
    bohlam(ctx, ctx.grup, -5.85, 4.42, 6.6, .95, 16);
    // papan parkir + pot + motor pelanggan
    CYL(g, .05, .05, 1.9, 6.45, .95, 6.9, MAT(0x4a5058, .6), { segmen: 8 });
    papan(g, 1.7, .62, 6.45, 2.15, 6.9, [{ teks: 'PARKIR MOTOR', ukuran: 54 }],
      { tekstur: { latar: '#2456a6', warna: '#ffffff', lebar: 420, tinggi: 150 } });
    potTanaman(ctx.grup, -6.7, 3.3, 1);
    potTanaman(ctx.grup, 6.7, 3.3, .9);
    motor(ctx.grup, -4.65, 5.85, .1, 0x8c2f2f);
    motor(ctx.grup, -3.05, 5.95, -.05, 0x2e4a6b);
    motor(ctx.grup, 4.45, 5.85, .15, 0x3a7d3a);
    motor(ctx.grup, 5.95, 6.0, -.1, 0x3c3c40);

    figuran(ctx, 'mbak-kasir', 4.1, .3, .1, 'idle');
    figuran(ctx, 'ibu-kerudung', -1.85, -.7, 1.25, 'idle');
    figuran(ctx, 'anak-smp', -1.7, 4.3, .45, 'idle');
    figuran(ctx, 'mas-ojol', 3.1, 4.7, -.5, 'lambai');

    return {
      lebar: { label: '🎬 Lebar', posisi: [11, 8, 19], target: [0, 2.2, 0], fov: 50 },
      mata: { label: '🚶 Setinggi mata', posisi: [.6, 3.0, 15.5], target: [-.3, 2.3, -2], fov: 64 },
      dekat: { label: '👤 Dekat pintu & kasir', posisi: [-.6, 2.9, 7.2], target: [2.6, 1.9, .8], fov: 52 },
      atas: { label: '🦅 Dari atas', posisi: [0, 36, 17], target: [0, 0, 0], fov: 48 },
    };
  }

  // ---------- 8. Lapangan desa ----------
  function bangunLapangan(ctx) {
    tanahDasar(ctx, 170);
    rumahKampung(ctx, -13.5, -17.5, .4, { dinding: '#e8d9b8', atap: '#a8542f', aksen: 0x7a4a32 });
    rumahKampung(ctx, 13.5, -17.5, -.4, { dinding: '#cfe0d2', atap: '#8c4a34', aksen: 0x4a6b52, parabola: true });
    rumahKampung(ctx, 0, -21, 0, { dinding: '#f0e2cc', atap: '#96502e', aksen: 0x8a5a3a });

    const g = new THREE.Group(); ctx.grup.add(g);
    // lapangan rumput + tanah gundul tengah + garis lapangan
    const rumputLapangan = new THREE.Mesh(new THREE.PlaneGeometry(31, 19.5),
      MAT(0xffffff, 1, teksturNoise('#66854a', ['#55753d', '#75955a', '#5d7d43'], 30)));
    rumputLapangan.rotation.x = -Math.PI / 2;
    rumputLapangan.position.set(0, .01, -1);
    rumputLapangan.receiveShadow = true; g.add(rumputLapangan);
    const tanahTengah = new THREE.Mesh(new THREE.CircleGeometry(4.6, 28), matTanah());
    tanahTengah.rotation.x = -Math.PI / 2;
    tanahTengah.position.set(0, .025, -1);
    tanahTengah.scale.y = .72; tanahTengah.receiveShadow = true; g.add(tanahTengah);
    const garisMat = MAT(0xf2f0e4, .9);
    function garis(w, d, x, z) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), garisMat);
      m.rotation.x = -Math.PI / 2; m.position.set(x, .04, z);
      m.receiveShadow = true; g.add(m);
    }
    garis(27.4, .2, 0, -9.6); garis(27.4, .2, 0, 7.6);       // garis tepi panjang
    garis(.2, 17.2, -13.7, -1); garis(.2, 17.2, 13.7, -1);   // garis gawang
    garis(.2, 17.2, 0, -1);                                   // garis tengah
    const lingkaran = new THREE.Mesh(new THREE.RingGeometry(2.55, 2.75, 40), garisMat);
    lingkaran.rotation.x = -Math.PI / 2; lingkaran.position.set(0, .04, -1);
    lingkaran.receiveShadow = true; g.add(lingkaran);
    for (const sisi of [-1, 1]) { // kotak penalti
      garis(.18, 8.6, sisi * 10.4, -1);
      garis(3.3, .18, sisi * 12.05, -5.3);
      garis(3.3, .18, sisi * 12.05, 3.3);
    }
    // gawang dua ujung: tiang putih + jaring samar
    function gawang(x, arah) {
      const putih = MAT(0xf2f2ea, .5);
      for (const z of [-3.6, 1.6]) CYL(g, .09, .09, 3.2, x, 1.6, z, putih, { segmen: 12 });
      const mistar = CYL(g, .09, .09, 5.4, x, 3.2, -1, putih, { segmen: 12 });
      mistar.rotation.x = Math.PI / 2;
      const jaringMat = new THREE.MeshStandardMaterial({
        color: 0xffffff, roughness: 1, transparent: true, opacity: .16, side: THREE.DoubleSide });
      const belakang = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 3.1), jaringMat);
      belakang.rotation.y = Math.PI / 2;
      belakang.position.set(x + arah * 1.25, 1.55, -1); g.add(belakang);
      const atas = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 5.2), jaringMat);
      atas.rotation.x = -Math.PI / 2; atas.rotation.z = Math.PI / 2;
      atas.position.set(x + arah * .62, 3.12, -1); g.add(atas);
      for (const z of [-3.6, 1.6]) {
        const penopang = CYL(g, .05, .05, 1.7, x + arah * .62, 2.6, z, putih, { segmen: 8 });
        penopang.rotation.z = arah * .85;
      }
    }
    gawang(-12.8, -1);
    gawang(12.8, 1);
    // tiang bendera + papan nama + meja wasit di sisi utara
    tiangBendera(ctx, -6.5, -8.6, 8);
    for (const x of [5.4, 8.2]) CYL(g, .07, .08, 2.2, x, 1.1, -8.8, matKayu('#6f5136'), { segmen: 9 });
    papan(g, 3.6, 1.05, 6.8, 2.35, -8.8, [
      { teks: 'LAPANGAN DESA', ukuran: 78 },
      { teks: 'Jaga Kebersihan • Dilarang Buang Sampah', ukuran: 38, tebal: false },
    ], { tekstur: { latar: '#2e6b4a', warna: '#f5efe0', lebar: 640, tinggi: 190 } });
    B(g, 2.2, .12, .95, 0, 1.28, -8.8, matKayu('#8a6544'));
    for (const [x, z] of [[-.95, -9.15], [.95, -9.15], [-.95, -8.45], [.95, -8.45]])
      B(g, .11, 1.22, .11, x, .61, z, matKayu('#6f5136'));
    kursiPlastik(g, -.6, -9.55, 0, 0x3a7db8);
    kursiPlastik(g, .65, -9.55, 0, 0xc94f3c);
    // bangku penonton bertingkat sisi selatan + atap seng, celah jalan tengah
    for (const sisi of [-1, 1]) {
      const bx = sisi * 4.2;
      for (let tingkat = 0; tingkat < 3; tingkat++)
        B(g, 6.4, .42 + tingkat * .45, .85, bx, .21 + tingkat * .225, 9.15 + tingkat * .82,
          tingkat % 2 ? matKayu('#96714c') : matBeton());
      for (const x of [bx - 3.0, bx + 3.0])
        CYL(g, .08, .09, 3.9, x, 1.95, 11.15, MAT(0x4a5058, .6), { segmen: 9 });
      const atapTribun = B(g, 6.9, .09, 3.3, bx, 4.0, 10.05, matSeng());
      atapTribun.rotation.x = -.14;
    }
    B(g, 3.0, .1, 6.5, 0, .05, 11.2, matBeton(), { bayang: false }); // jalan paving masuk
    // pohon keliling + pagar bambu sisi utara
    pohon(g, -14.5, -8, 1.3);
    pohon(g, 14.5, -8, 1.2);
    pohon(g, -14.5, 6, 1.1, 'palem');
    pohon(g, 14.5, 6, 1.25);
    pohon(g, -9.5, -11.5, 1.15);
    pohon(g, 9.5, -11.5, 1.0);
    pagar(g, -8.5, -10.9, 12, 0, 0x8a9a7a);
    pagar(g, 8.5, -10.9, 12, 0, 0x8a9a7a);
    // bola sepak + cone latihan
    const bola = BOLA(g, .34, 1.6, .36, .5, MAT(0xf5f2e8, .6), { segmen: 18 });
    for (let i = 0; i < 6; i++) {
      const a = i * 1.13;
      BOLA(g, .11, 1.6 + Math.cos(a) * .3, .36 + Math.sin(a * 2) * .16, .5 + Math.sin(a) * .3,
        MAT(0x22242a, .7), { bayang: false });
    }
    for (let i = 0; i < 4; i++) {
      CYL(g, .05, .24, .55, -5.4 + i * 1.5, .28, 4.2, MAT(0xe8722a, .8), { segmen: 12 });
      B(g, .5, .06, .5, -5.4 + i * 1.5, .03, 4.2, MAT(0xe8722a, .8), { bayang: false });
    }
    // lampu sorot sudut selatan untuk malam
    for (const sisi of [-1, 1]) {
      CYL(g, .09, .12, 7.2, sisi * 13.5, 3.6, 7.9, MAT(0x4a5058, .6), { segmen: 10 });
      B(g, 1.15, .5, .22, sisi * 13.5, 7.35, 7.9, MAT(0x33383f, .6));
      bohlam(ctx, g, sisi * 13.5 - .3, 7.15, 8.05, 1.35, 24);
      bohlam(ctx, g, sisi * 13.5 + .3, 7.15, 8.05, 1.35, 24);
    }
    potTanaman(g, -2.2, 8.6, .95);
    potTanaman(g, 2.2, 8.6, .95);

    figuran(ctx, 'anak-sd', -2.6, -.6, 1.25, 'jalan',
      { jalan: { awal: [-2.6, -.6], akhir: [.9, .3], kecepatan: 2.0 } });
    figuran(ctx, 'anak-smp', 3.6, 1.9, -1.85, 'idle');
    figuran(ctx, 'bapak-ronda', -4.4, 9.15, Math.PI, 'duduk', { y: .45 });
    figuran(ctx, 'ibu-daster', 4.8, 9.15, Math.PI - .2, 'duduk', { y: .45 });
    figuran(ctx, 'pak-rt', 0, -7.5, .1, 'lambai');

    return {
      lebar: { label: '🎬 Lebar', posisi: [13, 10, 23], target: [0, 1.6, -2], fov: 50 },
      mata: { label: '🚶 Setinggi mata', posisi: [.5, 3.1, 13.5], target: [0, 2.0, -8], fov: 64 },
      dekat: { label: '👤 Dekat lingkaran tengah', posisi: [5.6, 3.2, 6.2], target: [.6, 1.4, -.4], fov: 52 },
      atas: { label: '🦅 Dari atas', posisi: [0, 40, 17], target: [0, 0, -1], fov: 48 },
    };
  }

  // ---------- 9. Puskesmas ----------
  function bangunPuskesmas(ctx) {
    tanahDasar(ctx, 150);
    jalanAspal(ctx, 6.4, 76, 0, 11.5, Math.PI / 2);
    rumahKampung(ctx, -14.5, -12, .55, { dinding: '#e8d9b8', atap: '#a8542f', aksen: 0x7a4a32 });
    rumahKampung(ctx, 14.5, -12.5, -.5, { dinding: '#eed9c4', atap: '#b05a30', aksen: 0x96603a, parabola: true });
    pohon(ctx.grup, -9.8, -2, 1.25);
    pohon(ctx.grup, 10, 0, 1.05, 'palem');

    const g = new THREE.Group(); ctx.grup.add(g);
    const putih = matDinding('#f4f6f0');
    const hijau = MAT(0x2e8a5c, .8), hijauTua = MAT(0x1f6b45, .8);
    // halaman paving + taman samping
    B(g, 15.5, .14, 6.2, 0, .07, 5.4, matBeton(), { bayang: false });
    for (const sisi of [-1, 1]) {
      B(g, 3.4, .3, 4.6, sisi * 7.6, .15, 4.6, matTanah(), { bayang: false });
      for (let i = 0; i < 7; i++)
        BOLA(g, .16, sisi * 7.6 + Math.cos(i * 2.4) * 1.15, .42, 4.6 + Math.sin(i * 2.4) * 1.7,
          MAT([0xd95763, 0xe8a13c, 0xf2e9c9][i % 3], .85), { bayang: false });
      potTanaman(g, sisi * 6.6, 7.9, 1);
    }
    // badan bangunan putih-hijau: dinding, fasad segmen, pintu tengah
    B(g, 12.6, .4, 7.6, 0, .2, -1.6, matBeton());
    B(g, 12.6, 4.4, .3, 0, 2.6, -5.25, putih);
    for (const sisi of [-1, 1]) B(g, .3, 4.4, 7.6, sisi * 6.15, 2.6, -1.6, putih);
    for (const sisi of [-1, 1]) B(g, 4.6, 4.4, .3, sisi * 4.0, 2.6, 2.05, putih);
    B(g, 3.4, 1.35, .3, 0, 4.12, 2.05, putih);
    B(g, 12.66, .55, .36, 0, 1.02, 2.05, hijau);
    B(g, 12.66, .3, .36, 0, 4.72, 2.05, hijau);
    const kacaMat = new THREE.MeshStandardMaterial({
      color: 0xcfe4ea, roughness: .12, metalness: 0, transparent: true, opacity: .35 });
    for (const sisi of [-1, 1]) { // pintu kaca + jendela fasad
      B(g, 1.55, 3.05, .07, sisi * .8, 1.92, 2.05, kacaMat, { bayang: false });
      B(g, .1, 3.05, .12, sisi * 1.6, 1.92, 2.05, hijauTua, { bayang: false });
      B(g, 2.75, 1.85, .12, sisi * 4.0, 2.95, 2.22, MAT(0xf2f7f2, .85));
      jendelaKaca(ctx, g, 2.5, 1.62, sisi * 4.0, 2.95, 2.3);
      for (let i = -1; i <= 1; i++)
        B(g, .06, 1.62, .06, sisi * 4.0 + i * .82, 2.95, 2.36, hijauTua, { bayang: false });
    }
    atapPelana(g, 14.2, 9.4, 2.0, 0, 4.85, -1.6,
      MAT(0xffffff, .9, teksturGenteng('#3a7d5c', '#2c6347')), { matBubungan: hijauTua });
    papan(g, 7.8, 1.05, 0, 4.18, 2.34, [
      { teks: 'PUSKESMAS', ukuran: 96 },
      { teks: 'Pusat Kesehatan Masyarakat • Sehat Bersama', ukuran: 40, tebal: false },
    ], { tekstur: { latar: '#ffffff', warna: '#1f6b45', bingkai: '#2e8a5c', lebar: 900, tinggi: 150 } });
    palangHijau(g, 5.55, 4.05, 2.28, .85);
    palangHijau(g, -5.55, 4.05, 2.28, .85);
    // poster kesehatan di fasad
    papan(g, 1.35, 1.7, -2.25, 2.5, 2.26, [
      { teks: 'CUCI TANGAN', ukuran: 52 }, { teks: 'PAKAI SABUN', ukuran: 52 },
      { teks: 'Sebelum makan', ukuran: 40, tebal: false }, { teks: '& sesudah BAB', ukuran: 40, tebal: false },
    ], { tekstur: { latar: '#eaf5ee', warna: '#1f6b45', bingkai: '#2e8a5c', lebar: 330, tinggi: 420 },
      belakang: false });
    papan(g, 1.35, 1.7, 2.25, 2.5, 2.26, [
      { teks: 'POSYANDU', ukuran: 56 }, { teks: 'Tiap Rabu', ukuran: 48 },
      { teks: 'Balita & Lansia', ukuran: 40, tebal: false }, { teks: 'Jam 08.00', ukuran: 40, tebal: false },
    ], { tekstur: { latar: '#fdf6e0', warna: '#8a5a1f', bingkai: '#e8a13c', lebar: 330, tinggi: 420 },
      belakang: false });
    // teras ruang tunggu beratap + tiang hijau
    B(g, 13.2, .34, 3.9, 0, .17, 3.95, matBeton());
    for (const x of [-5.9, -2.0, 2.0, 5.9])
      CYL(g, .11, .13, 3.35, x, 2.0, 5.55, hijauTua, { segmen: 10 });
    const atapTeras = B(g, 13.8, .12, 4.3, 0, 3.82, 3.95, matSeng());
    atapTeras.rotation.x = .11;
    B(g, 13.8, .3, .1, 0, 3.58, 6.02, hijau);
    // bangku ruang tunggu (menghadap fasad/loket) + loket pendaftaran
    bangkuPanjang(g, -3.6, 3.45, Math.PI, 4.3, 0x2e8a5c, .34);
    bangkuPanjang(g, -3.6, 4.95, Math.PI, 4.3, 0x2e8a5c, .34);
    bangkuPanjang(g, 3.9, 5.35, Math.PI, 3.5, 0x2e8a5c, .34);
    B(g, 3.1, 1.18, 1.05, 4.3, .93, 3.15, MAT(0xf4f6f0, .8));
    B(g, 3.2, .1, 1.15, 4.3, 1.57, 3.15, hijau);
    B(g, 2.7, 1.05, .07, 4.3, 2.28, 2.72, kacaMat, { bayang: false });
    B(g, 2.85, .1, .12, 4.3, 2.84, 2.72, hijauTua, { bayang: false });
    papan(g, 2.9, .58, 4.3, 3.22, 2.3, [{ teks: 'LOKET PENDAFTARAN', ukuran: 58 }],
      { tekstur: { latar: '#1f6b45', warna: '#ffffff', lebar: 640, tinggi: 120 } });
    B(g, .7, .08, .5, 3.6, 1.66, 3.15, MAT(0xfdfaf0, .9), { bayang: false }); // berkas
    B(g, .55, .42, .08, 5.05, 1.9, 2.95, MAT(0x1c1e22, .5)).rotation.x = -.1;  // monitor loket
    // kursi roda samping teras
    const kursiRoda = new THREE.Group();
    kursiRoda.position.set(6.95, 0, 4.3); kursiRoda.rotation.y = -.45; g.add(kursiRoda);
    B(kursiRoda, .72, .09, .68, 0, .82, 0, MAT(0x2e4a6b, .85));
    B(kursiRoda, .72, .85, .09, 0, 1.3, -.36, MAT(0x2e4a6b, .85));
    for (const sisi of [-1, 1]) {
      const rodaBesar = new THREE.Mesh(new THREE.TorusGeometry(.42, .045, 8, 24), MAT(0x33383f, .6));
      rodaBesar.position.set(sisi * .42, .45, -.12);
      rodaBesar.rotation.y = Math.PI / 2;
      rodaBesar.castShadow = true; kursiRoda.add(rodaBesar);
      CYL(kursiRoda, .13, .13, .07, sisi * .34, .14, .42, MAT(0x33383f, .7), { segmen: 12 })
        .rotation.z = Math.PI / 2;
      B(kursiRoda, .07, .07, .62, sisi * .4, 1.12, .02, MAT(0x9aa4ac, .45));
    }
    // papan palang hijau berdiri di halaman
    CYL(g, .06, .07, 2.1, 5.6, 1.05, 6.9, hijauTua, { segmen: 9 });
    palangHijau(g, 5.6, 2.55, 6.9, 1.05);
    papan(g, 1.85, .5, 5.6, 1.72, 6.94, [{ teks: 'PUSKESMAS', ukuran: 60 }],
      { tekstur: { latar: '#ffffff', warna: '#1f6b45', bingkai: '#2e8a5c', lebar: 420, tinggi: 110 } });
    // lampu teras + dalam + halaman
    bohlam(ctx, g, -3.5, 3.42, 4.3, 1.05, 15);
    bohlam(ctx, g, 3.5, 3.42, 4.3, 1.05, 15);
    bohlam(ctx, g, 0, 3.5, 1.1, .9, 13);
    CYL(ctx.grup, .07, .09, 4.6, -6.9, 2.3, 8.1, MAT(0x4a5058, .6), { segmen: 10 });
    B(ctx.grup, 1.25, .09, .09, -6.35, 4.58, 8.1, MAT(0x4a5058, .6));
    bohlam(ctx, ctx.grup, -5.85, 4.42, 8.1, .9, 15);
    motor(ctx.grup, -5.3, 7.9, .15, 0x2e4a6b);
    motor(ctx.grup, -3.85, 8.0, -.1, 0x8c2f2f);

    figuran(ctx, 'ibu-kerudung', -4.3, 3.45, Math.PI + .15, 'duduk', { y: .74 });
    figuran(ctx, 'nenek-kebaya', -2.7, 4.95, Math.PI - .2, 'duduk', { y: .74 });
    figuran(ctx, 'mbak-kasir', 4.3, 2.42, .05, 'idle', { y: .34 });
    figuran(ctx, 'anak-sd', 1.8, 6.6, -.6, 'idle');
    figuran(ctx, 'bapak-kantor', -6.2, 8.8, Math.PI / 2, 'jalan',
      { jalan: { awal: [-6.2, 8.8], akhir: [2.2, 8.8], kecepatan: 1.7 } });

    return {
      lebar: { label: '🎬 Lebar', posisi: [11, 8, 20], target: [0, 2.2, 0], fov: 50 },
      mata: { label: '🚶 Setinggi mata', posisi: [.6, 3.0, 16], target: [-.3, 2.4, -2], fov: 64 },
      dekat: { label: '👤 Dekat ruang tunggu', posisi: [-.8, 2.9, 8.6], target: [-3.2, 1.9, 3.2], fov: 52 },
      atas: { label: '🦅 Dari atas', posisi: [0, 36, 17], target: [0, 0, 0], fov: 48 },
    };
  }

  // ---------- 10. Balai desa / pendopo ----------
  function bangunBalaiDesa(ctx) {
    tanahDasar(ctx, 150);
    jalanAspal(ctx, 6.4, 76, 0, 11.5, Math.PI / 2);
    rumahKampung(ctx, -14.5, -12, .55, { dinding: '#e8d9b8', atap: '#a8542f', aksen: 0x7a4a32 });
    rumahKampung(ctx, 14.5, -12.5, -.5, { dinding: '#d8e2ea', atap: '#7d4630', aksen: 0x4a5f74, parabola: true });
    pohon(ctx.grup, -10, -1, 1.35);
    pohon(ctx.grup, 10.2, -1, 1.2);
    pohon(ctx.grup, -11, 5.5, 1.0, 'palem');

    const g = new THREE.Group(); ctx.grup.add(g);
    const kayu = matKayu('#7a5233'), kayuTua = matKayu('#5d3f24');
    const hijauTua = MAT(0x1f5c42, .8);
    // taman depan: bed bunga dua sisi, paving tengah, bangku taman
    for (const sisi of [-1, 1]) {
      B(g, 4.6, .42, 1.7, sisi * 4.5, .21, 7.6, matTanah(), { bayang: false });
      B(g, 4.75, .5, .18, sisi * 4.5, .25, 8.5, matBeton(), { bayang: false });
      B(g, 4.75, .5, .18, sisi * 4.5, .25, 6.7, matBeton(), { bayang: false });
      for (let i = 0; i < 11; i++)
        BOLA(g, .17, sisi * 4.5 - 2 + i * .4, .58, 7.6 + Math.sin(i * 2.2) * .45,
          MAT([0xd95763, 0xe8a13c, 0xf2e9c9, 0xc94f8c][i % 4], .85), { bayang: false });
      potTanaman(g, sisi * 2.1, 5.6, 1.05);
    }
    B(g, 3.0, .12, 6.2, 0, .06, 7.9, matBeton(), { bayang: false });
    bangkuPanjang(g, -3.4, 9.55, Math.PI, 2.6, 0x2e6b4a);
    // panggung pendopo + tangga tengah
    B(g, 13.5, .55, 8.5, 0, .28, -1.2, matBeton());
    B(g, 13.1, .1, 8.1, 0, .6, -1.2, matDinding('#e9dfc6'), { bayang: false });
    B(g, 3.4, .24, 1.05, 0, .34, 3.6, matBeton());
    B(g, 3.4, .24, 1.05, 0, .12, 4.45, matBeton());
    B(g, 2.6, .05, 5.6, 0, .68, -.3, MAT(0x8c2f35, 1), { bayang: false }); // karpet merah
    // tiang kayu pendopo + balok keliling
    const posisiTiang = [[-5.9, 2.6], [-2.0, 2.6], [2.0, 2.6], [5.9, 2.6],
      [-5.9, -1.2], [5.9, -1.2], [-5.9, -5.0], [-2.0, -5.0], [2.0, -5.0], [5.9, -5.0]];
    for (const [x, z] of posisiTiang) {
      CYL(g, .15, .18, 4.25, x, 2.77, z, kayuTua, { segmen: 12 });
      B(g, .52, .5, .52, x, .9, z, matBeton());
    }
    B(g, 12.4, .32, .26, 0, 4.98, 2.6, kayuTua);
    B(g, 12.4, .32, .26, 0, 4.98, -5.0, kayuTua);
    for (const sisi of [-1, 1]) B(g, .26, .32, 7.9, sisi * 5.9, 4.98, -1.2, kayuTua);
    // atap joglo tumpang dua + mustaka
    atapPelana(g, 15.2, 10.2, 2.35, 0, 5.12, -1.2,
      MAT(0xffffff, .95, teksturGenteng('#8c4a2c', '#6e3820')), { matBubungan: MAT(0x5d2f18, .95) });
    B(g, 6.6, .85, 4.6, 0, 7.55, -1.2, matDinding('#e9dfc6'));
    atapPelana(g, 7.9, 5.9, 1.65, 0, 7.95, -1.2,
      MAT(0xffffff, .95, teksturGenteng('#8c4a2c', '#6e3820')), { matBubungan: MAT(0x5d2f18, .95) });
    CYL(g, .04, .34, .85, 0, 9.95, -1.2, MAT(0xc9a227, .45), { segmen: 12 });
    // dinding belakang + papan pengumuman & struktur + lambang
    B(g, 13, 3.5, .3, 0, 2.4, -5.3, matDinding('#efe6cc'));
    B(g, 13.06, .85, .34, 0, 1.05, -5.3, matDinding('#9db89a'));
    papan(g, 3.1, 1.9, -3.9, 2.85, -5.1, [
      { teks: 'PENGUMUMAN', ukuran: 58, warna: '#1f5c42' },
      { teks: 'Kerja bakti Minggu pagi', ukuran: 42, tebal: false },
      { teks: 'Posyandu tiap Rabu', ukuran: 42, tebal: false },
      { teks: 'Ronda malam tetap jalan', ukuran: 42, tebal: false },
    ], { tekstur: { latar: '#fdfaf0', warna: '#33302a', bingkai: '#1f5c42', lebar: 520, tinggi: 320 } });
    papan(g, 3.1, 1.9, 3.9, 2.85, -5.1, [
      { teks: 'STRUKTUR DESA', ukuran: 56, warna: '#1f5c42' },
      { teks: 'Kepala Desa', ukuran: 44, tebal: false },
      { teks: 'Sekretaris • Bendahara', ukuran: 44, tebal: false },
      { teks: 'Kepala Dusun • RT/RW', ukuran: 44, tebal: false },
    ], { tekstur: { latar: '#fdfaf0', warna: '#33302a', bingkai: '#1f5c42', lebar: 520, tinggi: 320 } });
    const lambang = CYL(g, .62, .62, .09, 0, 3.55, -5.08, MAT(0xc9a227, .45), { segmen: 24 });
    lambang.rotation.x = Math.PI / 2;
    const lambangDalam = CYL(g, .44, .44, .11, 0, 3.55, -5.08, hijauTua, { segmen: 24 });
    lambangDalam.rotation.x = Math.PI / 2;
    // papan nama di balok depan
    papan(g, 7.9, 1.12, 0, 4.32, 2.82, [
      { teks: 'BALAI DESA', ukuran: 102 },
      { teks: 'Kantor Kepala Desa • Melayani Warga', ukuran: 42, tebal: false },
    ], { tekstur: { latar: '#1f5c42', warna: '#f5efe0', lebar: 940, tinggi: 140 },
      warnaBelakang: 0x17452f });
    // meja rapat panjang + taplak, mikrofon, berkas, botol air
    B(g, 6.5, .16, 1.55, 0, 1.58, -3.4, kayu);
    B(g, 6.6, .07, 1.1, 0, 1.69, -3.4, hijauTua, { bayang: false });
    for (const [x, z] of [[-3.0, -3.95], [3.0, -3.95], [-3.0, -2.85], [3.0, -2.85]])
      B(g, .15, .95, .15, x, 1.12, z, kayuTua);
    for (const x of [-2.4, 0, 2.4]) {
      CYL(g, .035, .05, .5, x, 1.95, -3.75, MAT(0x22242a, .6), { segmen: 8 }).rotation.x = .35;
      BOLA(g, .09, x, 2.2, -3.85, MAT(0x33383f, .7), { bayang: false });
      B(g, .62, .04, .45, x + .45, 1.75, -3.35, MAT(0xfdfaf0, .95), { bayang: false, rotY: .15 });
      CYL(g, .07, .07, .34, x - .5, 1.9, -3.3, MAT(0x9fc4d4, .35), { segmen: 10, bayang: false });
    }
    for (const x of [-2.4, 0, 2.4]) kursiPlastik(g, x, -4.6, 0, 0x2e6b4a, .65);
    for (const x of [-1.6, 1.6]) kursiPlastik(g, x, -2.15, Math.PI, 0x3a7db8, .65);
    // kursi hadirin dua blok, lorong tengah bebas
    const warnaKursi = [0x3a7db8, 0xc94f3c, 0x2e9a5c, 0xe8a13c];
    for (const sisi of [-1, 1])
      for (let baris = 0; baris < 2; baris++)
        for (let i = 0; i < 3; i++)
          kursiPlastik(g, sisi * (2.3 + i * 1.25), -.45 + baris * 1.35, Math.PI,
            warnaKursi[(i + baris + (sisi > 0 ? 1 : 0)) % 4], .65);
    // speaker tripod sudut pendopo + tiang bendera taman
    const speaker = new THREE.Group(); speaker.position.set(5.65, .65, 1.9); speaker.rotation.y = -.5; g.add(speaker);
    B(speaker, .72, 1.05, .62, 0, 1.85, 0, MAT(0x22242a, .7));
    CYL(speaker, .26, .26, .07, 0, 1.95, .33, MAT(0x3c4046, .7), { segmen: 16 }).rotation.x = Math.PI / 2;
    CYL(speaker, .14, .14, .07, 0, 1.5, .33, MAT(0x3c4046, .7), { segmen: 14 }).rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3;
      const kaki = CYL(speaker, .035, .035, 1.45, Math.sin(a) * .32, .68, Math.cos(a) * .32,
        MAT(0x33383f, .6), { segmen: 8 });
      kaki.rotation.z = Math.sin(a) * .42; kaki.rotation.x = -Math.cos(a) * .42;
    }
    tiangBendera(ctx, -5.3, 6.9, 8.5);
    papan(g, 2.3, .72, 5.6, 1.55, 9.7, [
      { teks: 'TAMAN DESA', ukuran: 58 },
    ], { tekstur: { latar: '#2e6b4a', warna: '#f5efe0', lebar: 460, tinggi: 140 } });
    for (const x of [4.7, 6.5]) CYL(g, .06, .07, 1.5, x, .75, 9.66, matKayu('#6f5136'), { segmen: 8 });
    // lampu pendopo gantung
    for (const [x, z] of [[-3.0, -1.2], [3.0, -1.2], [0, 2.1]]) {
      CYL(g, .025, .025, .7, x, 4.85, z, MAT(0x333, .7), { segmen: 6 });
      bohlam(ctx, g, x, 4.42, z, 1.1, 16);
    }
    motor(ctx.grup, 7.9, 5.9, -.3, 0x2e4a6b);
    motor(ctx.grup, 8.9, 4.4, .25, 0x8c2f2f);

    figuran(ctx, 'pak-rt', 0, -4.6, .05, 'duduk', { y: 1.03 });
    figuran(ctx, 'bapak-kantor', -2.4, -4.6, .25, 'duduk', { y: 1.03 });
    figuran(ctx, 'ibu-kerudung', -3.55, .9, Math.PI + .15, 'duduk', { y: 1.03 });
    figuran(ctx, 'petani-lokal', 3.55, -.45, Math.PI - .15, 'duduk', { y: 1.03 });
    figuran(ctx, 'anak-sd', -6.5, 10.2, Math.PI / 2, 'jalan',
      { jalan: { awal: [-6.5, 10.2], akhir: [6.5, 10.2], kecepatan: 1.9 } });

    return {
      lebar: { label: '🎬 Lebar', posisi: [12, 9, 21], target: [0, 2.4, -1], fov: 50 },
      mata: { label: '🚶 Setinggi mata', posisi: [.5, 3.1, 15.5], target: [0, 2.6, -3], fov: 64 },
      dekat: { label: '👤 Dekat meja rapat', posisi: [4.8, 3.3, 3.4], target: [-.4, 2.0, -3.2], fov: 52 },
      atas: { label: '🦅 Dari atas', posisi: [0, 38, 17], target: [0, 0, 0], fov: 48 },
    };
  }

  // ---------- registry ----------
  const PEMBANGUN = {
    'jalan-kampung': bangunJalanKampung,
    'pos-ronda': bangunPosRonda,
    'warung-kopi': bangunWarung,
    'dalam-rumah': bangunDalamRumah,
    'mushola': bangunMushola,
    'bengkel': bangunBengkel,
    'minimarket': bangunMinimarket,
    'lapangan': bangunLapangan,
    'puskesmas': bangunPuskesmas,
    'balai-desa': bangunBalaiDesa,
  };
  const DAFTAR = [
    { nama: 'jalan-kampung', label: '🛣️ Jalan Kampung + Gang', ket: 'Rumah rapat, tiang listrik, gang sempit, gerobak bakso' },
    { nama: 'pos-ronda', label: '🛖 Pos Ronda', ket: 'Bangku bapak-bapak, kentongan, kopi, jadwal ronda' },
    { nama: 'warung-kopi', label: '☕ Warung Kopi Bu Sari', ket: 'Etalase lauk, toples kerupuk, bangku pelanggan' },
    { nama: 'dalam-rumah', label: '🏠 Dalam Rumah', ket: 'Ruang tamu, TV, kipas berputar, dapur, sudut kamar' },
    { nama: 'mushola', label: '🕌 Mushola Al-Ikhlas', ket: 'Kubah, menara speaker, tempat wudhu, bedug, sajadah' },
    { nama: 'bengkel', label: '🔧 Bengkel Tambal Ban', ket: 'Bengkel terbuka, motor servis, ban bertumpuk, kompresor' },
    { nama: 'minimarket', label: '🏪 Minimarket Berkah', ket: 'Etalase kaca, rak gondola, kasir, parkir motor' },
    { nama: 'lapangan', label: '⚽ Lapangan Desa', ket: 'Gawang, garis lapangan, tiang bendera, bangku penonton' },
    { nama: 'puskesmas', label: '🏥 Puskesmas', ket: 'Ruang tunggu, loket pendaftaran, palang hijau, poster sehat' },
    { nama: 'balai-desa', label: '🏛️ Balai Desa', ket: 'Pendopo joglo, meja rapat, kursi hadirin, taman, tiang bendera' },
  ];

  function bangun(scene, nama, opsi) {
    const pembangun = PEMBANGUN[nama];
    if (!pembangun) throw new Error('Panggung tidak dikenal: ' + nama);
    const ctx = buatKonteks(scene, nama, opsi);
    const titikMentah = pembangun(ctx);
    const kameraTitik = {};
    for (const [kunci, v] of Object.entries(titikMentah)) {
      kameraTitik[kunci] = {
        label: v.label, fov: v.fov || 52,
        posisi: new THREE.Vector3(...v.posisi),
        target: new THREE.Vector3(...v.target),
      };
    }
    setWaktuCtx(ctx, (opsi && opsi.waktu) || 'siang');
    return {
      grup: ctx.grup,
      kameraTitik,
      setWaktu: mode => setWaktuCtx(ctx, mode),
      update: dt => updateCtx(ctx, dt),
      dispose() {
        scene.remove(ctx.grup);
        ctx.grup.traverse(o => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) {
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            mats.forEach(m => { if (m.map && !cacheTex.has(m.map)) m.map.dispose(); m.dispose(); });
          }
        });
      },
      siap: Promise.all(ctx.janji),
      get dimuat() { return ctx.dimuat; },
      get total() { return ctx.total; },
    };
  }

  global.Panggung = { bangun, DAFTAR };
})(typeof window !== 'undefined' ? window : globalThis);
