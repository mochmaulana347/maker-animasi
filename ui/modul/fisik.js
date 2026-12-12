/*
 * Fisik — fondasi physical realism Maker Animasi Kampung (v1.6).
 *
 * Hybrid animation: keyframe/gesture prosedural tetap jadi sumber pose,
 * modul ini menambahkan koreksi fisik di atasnya:
 *   - gait berbasis jarak tempuh (stance foot-locking, swing, stride
 *     mengikuti kecepatan root -> anti foot-sliding),
 *   - IK dua sendi (kaki & tangan) untuk kontak permukaan/objek,
 *   - collision swept AABB (continuous, substep) vs penghalang naskah,
 *   - pemisahan antarkarakter,
 *   - state machine gerakan dengan blending,
 *   - validator timeline otomatis + saran auto-fix aman.
 *
 * Modul ini murni matematika (tanpa THREE) supaya bisa diuji di Node:
 *   const Fisik = require('./ui/modul/fisik.js')  /  window.Fisik
 * Isi naskah adalah data; modul ini tidak menjalankan kode dari naskah.
 */
(function (global) {
  'use strict';

  const VERSI_API = 3;               // versi schema scene script yang didukung
  const DIM = {                      // proporsi karakter blok tinggi 2.6
    tinggi: 2.6, lebar: 0.72, kedalaman: 0.44,
    pinggulY: 0.975, kaki: 0.975, paha: 0.4875, betis: 0.4875,
    lengan: 0.975, lenganAtas: 0.4875, lenganBawah: 0.4875,
    bahuY: 2.11, kepalaY: 2.28, radiusBadan: 0.34,
  };
  const jepit = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const halus = t => { t = jepit(t, 0, 1); return t * t * (3 - 2 * t); };

  // ---------- gait: langkah mengikuti kecepatan root ----------
  // Panjang satu langkah (heel-strike ke heel-strike kaki sama = 2x ini
  // per siklus penuh). Kecepatan jalan naskah ~1.55 u/dtk, lari ~3.4.
  function panjangLangkah(kecepatan) {
    // Tetap per mode (jalan/lari): stride yang berubah mengikuti
    // kecepatan sesaat membuat fase langkah melompat = foot sliding.
    // Frekuensi langkah yang menyesuaikan kecepatan root.
    return Math.abs(kecepatan || 0) > 2.3 ? 1.4 : 0.8;
  }
  // Frekuensi siklus (langkah/detik per kaki) yang konsisten dengan root:
  // v = panjangLangkah * 2 * frekuensi  ->  frekuensi = v/(2*L)
  function frekuensiLangkah(kecepatan) {
    const v = Math.abs(kecepatan || 0);
    return v < 0.02 ? 0 : v / (2 * panjangLangkah(v));
  }
  const RASIO_STANCE = 0.62;         // 62% siklus kaki menapak (jalan)

  /*
   * Target kaki dalam ruang lokal karakter (z = arah hadap, x = samping).
   * faseJarak: jarak tempuh kumulatif root (satuan dunia) — fase langkah
   * diturunkan dari JARAK, bukan waktu, jadi kaki stance terkunci ke tanah
   * persis secepat root bergerak (anti-sliding secara konstruksi).
   * sisi: -1 kiri, +1 kanan. kecepatan: kecepatan root saat ini.
   * tinggiTanahLokal(zRel): tinggi permukaan di depan/belakang root
   * relatif terhadap root, untuk tangga/rampa.
   */
  function targetKaki(sisi, faseJarak, kecepatan, tinggiTanahLokal) {
    const L = panjangLangkah(kecepatan);
    const siklus = 2 * L;                       // jarak satu siklus penuh
    let u = ((faseJarak / siklus) + (sisi > 0 ? 0.5 : 0)) % 1;
    if (u < 0) u += 1;
    const lari = Math.abs(kecepatan) > 2.3;
    const stanceRasio = lari ? 0.42 : RASIO_STANCE;
    let zRel, yAngkat, stance;
    if (u < stanceRasio) {
      // stance: kaki bergerak mundur relatif root persis secepat root,
      // dari +L*stanceRasio/… ke belakang; kecepatan relatif = -v.
      const p = u / stanceRasio;                // 0..1 selama stance
      // rentang stance = jarak root selama stance, jadi kecepatan kaki
      // relatif root = -kecepatan root persis (kaki diam terhadap tanah)
      zRel = (0.5 - p) * (siklus * stanceRasio);
      yAngkat = 0; stance = true;
    } else {
      const p = (u - stanceRasio) / (1 - stanceRasio);
      zRel = (-0.5 + halus(p)) * (siklus * stanceRasio);
      yAngkat = Math.sin(p * Math.PI) * (lari ? 0.34 : 0.17);
      stance = false;
    }
    const tanah = tinggiTanahLokal ? tinggiTanahLokal(zRel, sisi) : 0;
    return {
      x: sisi * 0.17, z: zRel, y: tanah + yAngkat,
      stance, fase: u, panjangLangkah: L,
    };
  }

  // ---------- IK dua sendi (bidang sagital) ----------
  // target: {depan, atas} relatif pangkal sendi (depan = arah hadap,
  // atas = ke atas; kaki menunjuk ke bawah jadi atas negatif).
  // tekuk: +1 lutut/siku menekuk ke depan-bawah (kaki), -1 siku ke belakang.
  // Mengembalikan sudut rotasi X pangkal & sendi tengah ala pose gesture:
  // rotasi X negatif = anggota badan berayun ke depan.
  function ikDuaSendi(target, L1, L2, tekuk) {
    L1 = L1 || DIM.paha; L2 = L2 || DIM.betis; tekuk = tekuk == null ? 1 : tekuk;
    let depan = target.depan || 0, atas = target.atas || 0;
    let d = Math.hypot(depan, atas);
    const maks = (L1 + L2) * 0.999;
    let tercapai = true;
    if (d > maks) { depan *= maks / d; atas *= maks / d; d = maks; tercapai = false; }
    if (d < 0.02) { d = 0.02; atas = -0.02; }
    const cosSendi = jepit((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);
    const sudutDalam = Math.acos(cosSendi);            // sudut interior
    const tekukSendi = (Math.PI - sudutDalam) * tekuk; // 0 = lurus
    // arah ke target diukur dari sumbu "ke bawah" (anggota menggantung)
    const arahTarget = Math.atan2(depan, -atas);
    const cosPangkal = jepit((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    const geser = Math.acos(cosPangkal) * tekuk;
    // lutut (tekuk +1) berada di depan garis pinggul->kaki, siku (-1) di belakang
    const sudutPangkal = arahTarget + geser;
    return {
      // konversi ke rotasi X pose: ayun depan = rotasi X negatif
      rotPangkalX: -sudutPangkal,
      rotSendiX: tekukSendi,
      tercapai, jarak: d,
    };
  }

  // ---------- permukaan & penghalang dari naskah ----------
  // naskah.fisik = { permukaan: [...], penghalang: [...], interaksi: [...] }
  // permukaan: {jenis:'platform'|'tangga'|'rampa', x,z,w,d,tinggi,arah,anak}
  // penghalang: {x,z,w,d,tinggi?,nama?}  (AABB, y dari 0 sampai tinggi)
  function permukaanDariNaskah(naskah) {
    const f = (naskah && naskah.fisik) || {};
    return Array.isArray(f.permukaan) ? f.permukaan : [];
  }
  function tinggiTanah(x, z, permukaan) {
    let h = 0;
    for (const p of permukaan || []) {
      const w = p.w || 1, d = p.d || 1;
      if (Math.abs(x - (p.x || 0)) > w / 2 || Math.abs(z - (p.z || 0)) > d / 2) continue;
      const tinggi = p.tinggi || 0;
      if (p.jenis === 'platform') h = Math.max(h, tinggi);
      else if (p.jenis === 'tangga') {
        const anak = Math.max(1, p.anak || 4);
        const arah = p.arah || 'z+';
        let u;
        if (arah === 'z+') u = (z - ((p.z || 0) - d / 2)) / d;
        else if (arah === 'z-') u = (((p.z || 0) + d / 2) - z) / d;
        else if (arah === 'x+') u = (x - ((p.x || 0) - w / 2)) / w;
        else u = (((p.x || 0) + w / 2) - x) / w;
        const tingkat = Math.ceil(jepit(u, 0, 1) * anak) / anak;
        h = Math.max(h, tingkat * tinggi);
      } else if (p.jenis === 'rampa') {
        const arah = p.arah || 'z+';
        let u;
        if (arah === 'z+') u = (z - ((p.z || 0) - d / 2)) / d;
        else if (arah === 'z-') u = (((p.z || 0) + d / 2) - z) / d;
        else if (arah === 'x+') u = (x - ((p.x || 0) - w / 2)) / w;
        else u = (((p.x || 0) + w / 2) - x) / w;
        h = Math.max(h, jepit(u, 0, 1) * tinggi);
      }
    }
    return h;
  }
  // Penghalang bawaan per panggung: perkiraan kasar dinding/bangunan di
  // tepi area main supaya karakter tidak menembus rumah. Naskah boleh
  // menimpa/menambah lewat naskah.fisik.penghalang; kosongkan dengan
  // naskah.fisik.penghalangBawaan=false.
  // Collider diukur dari geometri visual panggung.js (skala dunia nyata
  // panggung, bukan perkiraan): dinding, bangunan, etalase, bangku,
  // meja, tiang, pagar, pohon, motor, furnitur. Dekorasi kecil non-solid.
  const PENGHALANG_PANGGUNG = {
    'jalan-kampung': [
      { x: -11.5, z: 0, w: 7, d: 80, tinggi: 5, nama: 'deretan rumah kiri' },
      { x: 11.5, z: 0, w: 7, d: 80, tinggi: 5, nama: 'deretan rumah kanan' },
      { x: 16.5, z: 4.55, w: 22, d: .4, tinggi: 3.1, nama: 'dinding gang utara' },
      { x: 16.5, z: 7.45, w: 22, d: .4, tinggi: 2.7, nama: 'dinding gang selatan' },
      { x: -5.6, z: -3, w: 1.8, d: 1.2, tinggi: 2.4, nama: 'gerobak bakso' },
      { x: 4.9, z: -14, w: .8, d: 2, tinggi: 1.4, nama: 'motor parkir' },
      { x: -4.9, z: 17, w: .8, d: 2, tinggi: 1.4, nama: 'motor parkir' },
      { x: 5.0, z: 24, w: .8, d: 2, tinggi: 1.4, nama: 'motor parkir' },
      { x: -7.5, z: -22, w: .7, d: .7, tinggi: 4, nama: 'pohon' },
      { x: 7.8, z: -26, w: .7, d: .7, tinggi: 4, nama: 'pohon' },
      { x: -5.4, z: -12, w: .5, d: .5, tinggi: 6, nama: 'tiang listrik' },
      { x: -5.4, z: 8, w: .5, d: .5, tinggi: 6, nama: 'tiang listrik' },
    ],
    'pos-ronda': [
      { x: 0, z: -2.55, w: 7.6, d: .35, tinggi: 3.4, nama: 'dinding belakang pos' },
      { x: 0, z: -1.95, w: 6.6, d: 1.1, tinggi: 1.5, nama: 'bangku panjang pos' },
      { x: -3.05, z: .35, w: 1.1, d: 3.7, tinggi: 1.5, nama: 'bangku L pos' },
      { x: .6, z: -.55, w: 1.8, d: 1.05, tinggi: 1.6, nama: 'meja pos ronda' },
      { x: -3.4, z: 2.4, w: .45, d: .45, tinggi: 4.4, nama: 'tiang pos' },
      { x: 3.4, z: 2.4, w: .45, d: .45, tinggi: 4.4, nama: 'tiang pos' },
      { x: -3.4, z: -2.4, w: .45, d: .45, tinggi: 4.4, nama: 'tiang pos' },
      { x: 3.4, z: -2.4, w: .45, d: .45, tinggi: 4.4, nama: 'tiang pos' },
      { x: 0, z: 4.6, w: 13, d: .25, tinggi: 1.1, nama: 'pagar bambu' },
      { x: 5.6, z: 2.2, w: .9, d: 2, tinggi: 1.4, nama: 'motor parkir' },
    ],
    'warung-kopi': [
      { x: 0, z: -4.35, w: 11, d: .4, tinggi: 4.5, nama: 'dinding belakang warung' },
      { x: -5.35, z: -1, w: .4, d: 7, tinggi: 4.5, nama: 'dinding kiri warung' },
      { x: 5.35, z: -1, w: .4, d: 7, tinggi: 4.5, nama: 'dinding kanan warung' },
      { x: -2.6, z: 1.35, w: 4.8, d: 1.35, tinggi: 2.9, nama: 'etalase warung' },
      { x: -2.2, z: 3.15, w: 5.7, d: .95, tinggi: 1.15, nama: 'bangku pelanggan' },
      { x: 2.9, z: 1.7, w: 2.7, d: 1.2, tinggi: 1.45, nama: 'meja pelanggan' },
      { x: 2.9, z: 2.85, w: 2.7, d: .8, tinggi: 1.05, nama: 'bangku meja' },
      { x: 3.4, z: -3.6, w: 3.5, d: 1.2, tinggi: 2.2, nama: 'kompor warung' },
      { x: -5.1, z: 2.6, w: .35, d: .35, tinggi: 4.5, nama: 'tiang warung' },
      { x: 5.1, z: 2.6, w: .35, d: .35, tinggi: 4.5, nama: 'tiang warung' },
    ],
    'dalam-rumah': [
      { x: 0, z: -5.38, w: 15, d: .35, tinggi: 4.6, nama: 'dinding belakang rumah' },
      { x: -7.63, z: 0, w: .35, d: 10.5, tinggi: 4.6, nama: 'dinding kiri rumah' },
      { x: 7.63, z: 0, w: .35, d: 10.5, tinggi: 4.6, nama: 'dinding kanan rumah' },
      { x: 3.4, z: -3.55, w: .3, d: 3.4, tinggi: 4.6, nama: 'sekat dapur' },
      { x: -2.6, z: 3.6, w: 3.6, d: 1, tinggi: 1, nama: 'meja TV' },
      { x: -6.9, z: .9, w: 1, d: 2.3, tinggi: 3.8, nama: 'lemari' },
      { x: 5.5, z: -4.55, w: 4, d: 1.3, tinggi: 1.3, nama: 'meja dapur' },
      { x: 1.6, z: 2.9, w: .8, d: .8, tinggi: 2.4, nama: 'kipas angin' },
    ],
    'mushola': [
      { x: -3.4, z: -1.5, w: 3.2, d: 7.5, tinggi: 4.8, nama: 'bangunan mushola kiri' },
      { x: 3.4, z: -1.5, w: 3.2, d: 7.5, tinggi: 4.8, nama: 'bangunan mushola kanan' },
      { x: 0, z: -3.4, w: 3.6, d: 3.8, tinggi: 4.8, nama: 'ruang dalam mushola' },
      { x: 6.6, z: 1.8, w: 1.4, d: 1.4, tinggi: 7, nama: 'menara mushola' },
      { x: -7.3, z: .6, w: 2.4, d: 5.4, tinggi: 1.8, nama: 'tempat wudhu' },
      { x: 4.15, z: 3.7, w: 2.2, d: 1.3, tinggi: 2, nama: 'bedug' },
      { x: -5.6, z: 8.6, w: 7.5, d: .25, tinggi: 1.2, nama: 'pagar mushola' },
      { x: 5.6, z: 8.6, w: 7.5, d: .25, tinggi: 1.2, nama: 'pagar mushola' },
    ],
    'bengkel': [
      { x: 0, z: -4.85, w: 13, d: .4, tinggi: 4.6, nama: 'dinding belakang bengkel' },
      { x: -6.35, z: -2.7, w: .4, d: 4.6, tinggi: 4.6, nama: 'dinding kiri bengkel' },
      { x: 6.35, z: -2.7, w: .4, d: 4.6, tinggi: 4.6, nama: 'dinding kanan bengkel' },
      { x: -6.1, z: 3.7, w: .4, d: .4, tinggi: 4.6, nama: 'tiang bengkel' },
      { x: -2.05, z: 3.7, w: .4, d: .4, tinggi: 4.6, nama: 'tiang bengkel' },
      { x: 2.05, z: 3.7, w: .4, d: .4, tinggi: 4.6, nama: 'tiang bengkel' },
      { x: 6.1, z: 3.7, w: .4, d: .4, tinggi: 4.6, nama: 'tiang bengkel' },
      { x: -2.3, z: .6, w: 1.3, d: 2.3, tinggi: 1.4, nama: 'motor diservis' },
      { x: 3.2, z: -.8, w: 1.3, d: 2.3, tinggi: 1.4, nama: 'motor dibongkar' },
      { x: -4.8, z: -3.7, w: 2.2, d: 1.2, tinggi: 1.6, nama: 'tumpukan ban' },
      { x: 5.6, z: 2.55, w: 1.05, d: 1.05, tinggi: 1.25, nama: 'tumpukan ban' },
      { x: 4.6, z: -3.5, w: 1.95, d: 1.1, tinggi: 1.6, nama: 'kompresor angin' },
      { x: 1.8, z: -4.15, w: 3.4, d: 1.1, tinggi: 1.6, nama: 'meja kerja bengkel' },
      { x: -2.8, z: -4.35, w: 3.1, d: .75, tinggi: 2.3, nama: 'rak oli' },
      { x: -5.72, z: -.4, w: 1.05, d: 2.1, tinggi: 1.4, nama: 'drum oli' },
      { x: -4.3, z: 2.9, w: 2.8, d: .95, tinggi: 1.35, nama: 'bangku tunggu bengkel' },
      { x: 4.9, z: 5.7, w: .9, d: 2, tinggi: 1.4, nama: 'motor parkir' },
      { x: -5.7, z: 6.0, w: .9, d: 2, tinggi: 1.4, nama: 'motor parkir' },
    ],
    'minimarket': [
      { x: 0, z: -4.75, w: 12.4, d: .4, tinggi: 4.8, nama: 'dinding belakang minimarket' },
      { x: -6.05, z: -1.2, w: .4, d: 7.4, tinggi: 4.8, nama: 'dinding kiri minimarket' },
      { x: 6.05, z: -1.2, w: .4, d: 7.4, tinggi: 4.8, nama: 'dinding kanan minimarket' },
      { x: -3.5, z: 2.35, w: 4.8, d: .35, tinggi: 3.4, nama: 'etalase kaca minimarket' },
      { x: 3.5, z: 2.35, w: 4.8, d: .35, tinggi: 3.4, nama: 'etalase kaca minimarket' },
      { x: -3.7, z: -1.6, w: 1.1, d: 4.7, tinggi: 2.4, nama: 'rak gondola' },
      { x: 3.7, z: -2.2, w: 1.1, d: 3.5, tinggi: 2.4, nama: 'rak gondola' },
      { x: 0, z: -2.8, w: 1.1, d: 2.3, tinggi: 2.4, nama: 'rak gondola tengah' },
      { x: -2.5, z: -4.3, w: 5.1, d: 1.05, tinggi: 2.4, nama: 'rak dinding belakang' },
      { x: 4.1, z: 1.35, w: 2.8, d: 1.15, tinggi: 1.6, nama: 'meja kasir' },
      { x: -5.5, z: -.5, w: 1.05, d: 2.8, tinggi: 2.8, nama: 'kulkas minuman' },
      { x: 5.45, z: -.8, w: 1.15, d: 2.2, tinggi: 1.6, nama: 'freezer es krim' },
      { x: 1.75, z: 1.85, w: .85, d: .7, tinggi: 1.4, nama: 'keranjang belanja' },
      { x: -4.65, z: 5.85, w: .9, d: 2, tinggi: 1.4, nama: 'motor parkir' },
      { x: -3.05, z: 5.95, w: .9, d: 2, tinggi: 1.4, nama: 'motor parkir' },
      { x: 4.45, z: 5.85, w: .9, d: 2, tinggi: 1.4, nama: 'motor parkir' },
      { x: 5.95, z: 6.0, w: .9, d: 2, tinggi: 1.4, nama: 'motor parkir' },
    ],
    'lapangan': [
      { x: -12.8, z: -3.6, w: .4, d: .4, tinggi: 3.4, nama: 'tiang gawang' },
      { x: -12.8, z: 1.6, w: .4, d: .4, tinggi: 3.4, nama: 'tiang gawang' },
      { x: 12.8, z: -3.6, w: .4, d: .4, tinggi: 3.4, nama: 'tiang gawang' },
      { x: 12.8, z: 1.6, w: .4, d: .4, tinggi: 3.4, nama: 'tiang gawang' },
      { x: -6.5, z: -8.6, w: .55, d: .55, tinggi: 8, nama: 'tiang bendera' },
      { x: 6.8, z: -8.8, w: 3.7, d: .4, tinggi: 2.9, nama: 'papan lapangan desa' },
      { x: 0, z: -8.8, w: 2.3, d: 1.05, tinggi: 1.4, nama: 'meja wasit' },
      { x: -4.2, z: 9.95, w: 6.5, d: 2.7, tinggi: 1.7, nama: 'bangku penonton' },
      { x: 4.2, z: 9.95, w: 6.5, d: 2.7, tinggi: 1.7, nama: 'bangku penonton' },
      { x: -14.5, z: -8, w: .75, d: .75, tinggi: 4, nama: 'pohon' },
      { x: 14.5, z: -8, w: .75, d: .75, tinggi: 4, nama: 'pohon' },
      { x: -14.5, z: 6, w: .75, d: .75, tinggi: 4, nama: 'pohon' },
      { x: 14.5, z: 6, w: .75, d: .75, tinggi: 4, nama: 'pohon' },
      { x: -13.5, z: 7.9, w: .5, d: .5, tinggi: 7.4, nama: 'tiang lampu sorot' },
      { x: 13.5, z: 7.9, w: .5, d: .5, tinggi: 7.4, nama: 'tiang lampu sorot' },
    ],
    'puskesmas': [
      { x: 0, z: -5.25, w: 12.6, d: .4, tinggi: 4.8, nama: 'dinding belakang puskesmas' },
      { x: -6.15, z: -1.6, w: .4, d: 7.6, tinggi: 4.8, nama: 'dinding kiri puskesmas' },
      { x: 6.15, z: -1.6, w: .4, d: 7.6, tinggi: 4.8, nama: 'dinding kanan puskesmas' },
      { x: -4.0, z: 2.05, w: 4.6, d: .4, tinggi: 4.8, nama: 'fasad puskesmas kiri' },
      { x: 4.0, z: 2.05, w: 4.6, d: .4, tinggi: 4.8, nama: 'fasad puskesmas kanan' },
      { x: 4.3, z: 3.15, w: 3.2, d: 1.15, tinggi: 1.7, nama: 'loket pendaftaran' },
      { x: -3.6, z: 3.45, w: 4.4, d: .95, tinggi: 1.5, nama: 'bangku ruang tunggu' },
      { x: -3.6, z: 4.95, w: 4.4, d: .95, tinggi: 1.5, nama: 'bangku ruang tunggu' },
      { x: 3.9, z: 5.35, w: 3.6, d: .95, tinggi: 1.5, nama: 'bangku ruang tunggu' },
      { x: -5.9, z: 5.55, w: .4, d: .4, tinggi: 3.7, nama: 'tiang teras puskesmas' },
      { x: -2.0, z: 5.55, w: .4, d: .4, tinggi: 3.7, nama: 'tiang teras puskesmas' },
      { x: 2.0, z: 5.55, w: .4, d: .4, tinggi: 3.7, nama: 'tiang teras puskesmas' },
      { x: 5.9, z: 5.55, w: .4, d: .4, tinggi: 3.7, nama: 'tiang teras puskesmas' },
      { x: 5.6, z: 6.9, w: 1.9, d: .4, tinggi: 3.1, nama: 'papan palang hijau' },
      { x: 6.95, z: 4.3, w: .95, d: 1.15, tinggi: 1.4, nama: 'kursi roda' },
      { x: -5.3, z: 7.9, w: .9, d: 2, tinggi: 1.4, nama: 'motor parkir' },
      { x: -3.85, z: 8.0, w: .9, d: 2, tinggi: 1.4, nama: 'motor parkir' },
    ],
    'balai-desa': [
      { x: 0, z: -5.3, w: 13, d: .4, tinggi: 4.2, nama: 'dinding belakang balai desa' },
      { x: 0, z: -3.4, w: 6.6, d: 1.65, tinggi: 1.85, nama: 'meja rapat' },
      { x: -3.55, z: .22, w: 3.7, d: 2.5, tinggi: 1.55, nama: 'kursi hadirin kiri' },
      { x: 3.55, z: .22, w: 3.7, d: 2.5, tinggi: 1.55, nama: 'kursi hadirin kanan' },
      { x: -5.9, z: 2.6, w: .5, d: .5, tinggi: 5, nama: 'tiang pendopo' },
      { x: -2.0, z: 2.6, w: .5, d: .5, tinggi: 5, nama: 'tiang pendopo' },
      { x: 2.0, z: 2.6, w: .5, d: .5, tinggi: 5, nama: 'tiang pendopo' },
      { x: 5.9, z: 2.6, w: .5, d: .5, tinggi: 5, nama: 'tiang pendopo' },
      { x: -5.9, z: -1.2, w: .5, d: .5, tinggi: 5, nama: 'tiang pendopo' },
      { x: 5.9, z: -1.2, w: .5, d: .5, tinggi: 5, nama: 'tiang pendopo' },
      { x: 5.65, z: 1.9, w: .95, d: .95, tinggi: 2.6, nama: 'speaker pendopo' },
      { x: -5.3, z: 6.9, w: .55, d: .55, tinggi: 8.5, nama: 'tiang bendera' },
      { x: -4.5, z: 7.6, w: 4.7, d: 1.8, tinggi: .75, nama: 'bed bunga taman' },
      { x: 4.5, z: 7.6, w: 4.7, d: 1.8, tinggi: .75, nama: 'bed bunga taman' },
      { x: -3.4, z: 9.55, w: 2.7, d: .95, tinggi: 1.35, nama: 'bangku taman' },
      { x: 5.6, z: 9.7, w: 2.4, d: .4, tinggi: 1.95, nama: 'papan taman desa' },
      { x: 7.9, z: 5.9, w: .9, d: 2, tinggi: 1.4, nama: 'motor parkir' },
      { x: 8.9, z: 4.4, w: .9, d: 2, tinggi: 1.4, nama: 'motor parkir' },
    ],
  };
  function penghalangDariNaskah(naskah, panggung) {
    const f = (naskah && naskah.fisik) || {};
    const daftar = [];
    if (f.penghalangBawaan !== false && PENGHALANG_PANGGUNG[panggung])
      daftar.push(...PENGHALANG_PANGGUNG[panggung]);
    if (Array.isArray(f.penghalang)) daftar.push(...f.penghalang);
    return daftar;
  }

  // ---------- collision swept AABB (v2.0: multi-kontak + sliding) ----------
  // Karakter = AABB setengah lebar hx, setengah dalam hz. Gerak dari->ke
  // diuji kontinu (slab method per sumbu, CCD eksak) lalu sisa gerakan
  // DIPROYEKSIKAN ke bidang singgung permukaan (wall sliding): komponen
  // yang menembus dinding dibuang, komponen menyamping dipertahankan
  // penuh — jalan diagonal ke meja tetap meluncur ke samping, bukan
  // berhenti total. Resolusi iteratif multi-kontak menangani sudut &
  // beberapa collider sekaligus; depenetration dibatasi per panggilan
  // supaya karakter yang spawn di dalam kotak tidak terlempar ekstrem
  // (keluar bertahap beberapa frame, tanpa teleport). Sumbu horizontal
  // (XZ) dipisah dari vertikal: y hanya menentukan apakah kotak relevan
  // (di atas kotak / di bawah dasar kotak = lewat), tinggi tanah urusan
  // tinggiTanah()/gerakLangkah.
  const KULIT_KONTAK = 0.0015;   // jarak aman dari permukaan: anti getar
  function batasKotak(k, setengah, y, tinggiKarakter) {
    if (!k || k.solid === false) return null;
    const tinggiKotak = k.tinggi == null ? 3 : k.tinggi;
    const y0 = k.y0 || 0;
    if (y >= y0 + tinggiKotak) return null;                    // di atas kotak
    if (tinggiKarakter != null && y + tinggiKarakter <= y0) return null; // di bawah
    return {
      minX: (k.x || 0) - (k.w || 1) / 2 - setengah.x,
      maxX: (k.x || 0) + (k.w || 1) / 2 + setengah.x,
      minZ: (k.z || 0) - (k.d || 1) / 2 - setengah.z,
      maxZ: (k.z || 0) + (k.d || 1) / 2 + setengah.z,
      nama: k.nama || 'penghalang', kotak: k,
    };
  }
  function sweptAABB(dari, ke, setengah, penghalang, opsi) {
    opsi = opsi || {};
    let pos = { x: dari.x, y: dari.y || 0, z: dari.z };
    const tabrak = [], kontak = [], kontakKunci = new Set();
    const catatKontak = (b, normal, penetrasi) => {
      if (!tabrak.includes(b.nama)) tabrak.push(b.nama);
      const kunci = b.nama + '|' + normal.x + ',' + normal.z;
      if (kontakKunci.has(kunci)) return;
      kontakKunci.add(kunci);
      kontak.push({ titik: { x: pos.x, y: pos.y, z: pos.z },
        normal: { x: normal.x, z: normal.z },
        penghalang: b.nama, penetrasi: penetrasi || 0 });
    };
    const batas = (penghalang || [])
      .map(k => batasKotak(k, setengah, pos.y, opsi.tinggi))
      .filter(Boolean);
    const total = { x: ke.x - dari.x, z: ke.z - dari.z };
    const jarak = Math.hypot(total.x, total.z);
    // batas dorong keluar per panggilan (anti lemparan ekstrem)
    let sisaDorong = opsi.maksDorong == null
      ? Math.max(0.55, jarak + 0.35) : opsi.maksDorong;
    let terdorong = 0, penetrasiMaks = 0;

    // Depenetration iteratif: selesaikan penetrasi terdalam dulu, ulangi
    // karena keluar dari satu kotak bisa masuk kotak lain (sudut).
    // Posisi yang berulang = terjepit di antara collider: berhenti di
    // titik paling dangkal, jangan bergetar bolak-balik.
    function depenetration() {
      const pernah = new Set();
      for (let iter = 0; iter < 8; iter++) {
        let terburuk = null;
        for (const b of batas) {
          if (pos.x <= b.minX || pos.x >= b.maxX ||
              pos.z <= b.minZ || pos.z >= b.maxZ) continue;
          const keluar = [
            { d: pos.x - b.minX, nx: -1, nz: 0, x: b.minX - KULIT_KONTAK, z: pos.z },
            { d: b.maxX - pos.x, nx: 1, nz: 0, x: b.maxX + KULIT_KONTAK, z: pos.z },
            { d: pos.z - b.minZ, nx: 0, nz: -1, x: pos.x, z: b.minZ - KULIT_KONTAK },
            { d: b.maxZ - pos.z, nx: 0, nz: 1, x: pos.x, z: b.maxZ + KULIT_KONTAK },
          ].sort((a, c) => a.d - c.d)[0];
          if (!terburuk || keluar.d > terburuk.keluar.d)
            terburuk = { b, keluar };
        }
        if (!terburuk || sisaDorong <= 1e-6) return;
        const { b, keluar } = terburuk;
        penetrasiMaks = Math.max(penetrasiMaks, keluar.d);
        const kunciPos = pos.x.toFixed(4) + ',' + pos.z.toFixed(4);
        if (pernah.has(kunciPos)) return;      // jepitan sudut: diam stabil
        pernah.add(kunciPos);
        const langkahDorong = Math.min(keluar.d + KULIT_KONTAK, sisaDorong);
        const rasio = langkahDorong / (keluar.d + KULIT_KONTAK);
        pos = { x: pos.x + (keluar.x - pos.x) * rasio, y: pos.y,
          z: pos.z + (keluar.z - pos.z) * rasio };
        sisaDorong -= langkahDorong; terdorong += langkahDorong;
        catatKontak(b, { x: keluar.nx, z: keluar.nz }, keluar.d);
        if (rasio < 1) return;                 // jatah dorong habis frame ini
      }
    }

    // Substep CCD: slab method sendiri eksak untuk satu kotak, substep
    // membuat urutan kontak multi-collider & sudut tetap benar dan
    // objek tipis tidak pernah terlewat walau kecepatan sangat tinggi.
    const langkah = Math.max(1, Math.min(320, Math.ceil(jarak / 0.1)));
    let meluncur = false;
    for (let s = 0; s < langkah; s++) {
      let sisa = { x: total.x / langkah, z: total.z / langkah };
      depenetration();
      for (let iter = 0; iter < 4; iter++) {
        if (Math.abs(sisa.x) < 1e-9 && Math.abs(sisa.z) < 1e-9) break;
        let tMin = 1, normalMin = null, kotakMin = null;
        for (const b of batas) {
          let tAwal = 0, tAkhir = 1, normal = null, ok = true;
          for (const [p, v, mn, mx, nx, nz] of [
            [pos.x, sisa.x, b.minX, b.maxX, v => -Math.sign(v), () => 0],
            [pos.z, sisa.z, b.minZ, b.maxZ, () => 0, v => -Math.sign(v)]]) {
            if (Math.abs(v) < 1e-12) {
              if (p <= mn || p >= mx) { ok = false; break; }
            } else {
              let t1 = (mn - p) / v, t2 = (mx - p) / v;
              if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
              if (t1 > tAwal) { tAwal = t1; normal = { x: nx(v), z: nz(v) }; }
              tAkhir = Math.min(tAkhir, t2);
              if (tAwal > tAkhir) { ok = false; break; }
            }
          }
          if (ok && normal && tAwal >= 0 && tAwal < tMin) {
            tMin = tAwal; normalMin = normal; kotakMin = b;
          }
        }
        if (!kotakMin) { pos.x += sisa.x; pos.z += sisa.z; sisa = { x: 0, z: 0 }; break; }
        // maju sampai permukaan, sisakan kulit kontak, lalu proyeksikan
        // sisa gerakan ke bidang singgung (wall sliding sebenarnya)
        pos.x += sisa.x * tMin; pos.z += sisa.z * tMin;
        pos.x += normalMin.x * KULIT_KONTAK;
        pos.z += normalMin.z * KULIT_KONTAK;
        sisa = { x: sisa.x * (1 - tMin), z: sisa.z * (1 - tMin) };
        const tembus = sisa.x * normalMin.x + sisa.z * normalMin.z;
        if (tembus < 0) {
          sisa.x -= tembus * normalMin.x;
          sisa.z -= tembus * normalMin.z;
        }
        if (Math.hypot(sisa.x, sisa.z) > 1e-6) meluncur = true;
        catatKontak(kotakMin, normalMin, 0);
        depenetration();
      }
    }
    depenetration();
    return { pos, tabrak, kontak, meluncur,
      penetrasi: penetrasiMaks, terdorong };
  }
  // Pisahkan karakter yang bertumpuk (jarak minimum antar pusat badan).
  // opsi.penghalang: hasil pisah tidak boleh mendorong karakter masuk
  // dinding — tiap karakter didepenetration lagi setelah dipisah.
  function pisahAntarkarakter(daftar, jarakMin, opsi) {
    if (jarakMin && typeof jarakMin === 'object') { opsi = jarakMin; jarakMin = null; }
    opsi = opsi || {};
    jarakMin = jarakMin || 0.62;
    const hasil = daftar.map(d => ({ id: d.id, x: d.x, z: d.z, y: d.y || 0, diam: !!d.diam }));
    for (let iter = 0; iter < 4; iter++) {
      for (let i = 0; i < hasil.length; i++) for (let j = i + 1; j < hasil.length; j++) {
        const a = hasil[i], b = hasil[j];
        if (Math.abs(a.y - b.y) > 1.2) continue;
        let dx = b.x - a.x, dz = b.z - a.z;
        let d = Math.hypot(dx, dz);
        if (d >= jarakMin) continue;
        if (d < 1e-6) { dx = 1; dz = 0; d = 1; }
        const dorong = (jarakMin - d) / 2, ux = dx / d, uz = dz / d;
        if (!a.diam && !b.diam) { a.x -= ux * dorong; a.z -= uz * dorong; b.x += ux * dorong; b.z += uz * dorong; }
        else if (a.diam && !b.diam) { b.x += ux * dorong * 2; b.z += uz * dorong * 2; }
        else if (!a.diam && b.diam) { a.x -= ux * dorong * 2; a.z -= uz * dorong * 2; }
      }
      if (opsi.penghalang && opsi.penghalang.length) {
        const setengah = opsi.setengah || { x: RADIUS_KAPSUL, z: RADIUS_KAPSUL };
        for (const h of hasil) {
          const r = sweptAABB(h, h, setengah, opsi.penghalang);
          h.x = r.pos.x; h.z = r.pos.z;
        }
      }
    }
    return hasil;
  }
  // Steering lokal menghindari karakter bergerak: dorongan menjauh +
  // geser menyamping ke kanan sendiri (aturan kanan deterministik,
  // jadi dua karakter berpapasan memilih sisi berlawanan dan lewat),
  // plus perlambatan saat berhadapan sangat dekat. Mengembalikan
  // vektor koreksi kecepatan {x,z,faktorKecepatan}.
  function hindariKarakter(state, lain, opsi) {
    opsi = opsi || {};
    const radius = opsi.radius || 0.62;
    const jangkau = opsi.jangkau || 1.35;
    let x = 0, z = 0, faktor = 1;
    const arah = opsi.arah || { x: Math.sin(state.hadap || 0), z: Math.cos(state.hadap || 0) };
    const kanan = { x: -arah.z, z: arah.x };
    for (const o of lain || []) {
      if (!o || (state.id != null && o.id === state.id)) continue;
      const dx = state.x - o.x, dz = state.z - o.z;
      const d = Math.hypot(dx, dz);
      if (d > jangkau || Math.abs((state.y || 0) - (o.y || 0)) > 1.2) continue;
      const diDepan = -(dx * arah.x + dz * arah.z);   // >0: dia di depan saya
      const menyamping = -(dx * kanan.x + dz * kanan.z);
      const kuat = jepit(1 - d / jangkau, 0, 1);
      if (d > 1e-6) { x += dx / d * kuat * 0.9; z += dz / d * kuat * 0.9; }
      if (diDepan > 0 && Math.abs(menyamping) < radius) {
        // berpapasan: ambil sisi kanan sendiri, makin kuat makin dekat
        const geser = kuat * 1.5 * (1 - Math.abs(menyamping) / radius);
        x += kanan.x * geser; z += kanan.z * geser;
        if (d < radius * 1.15) faktor = Math.min(faktor, 0.45);
      }
    }
    return { x, z, faktorKecepatan: faktor };
  }

  // ---------- batas sendi & keseimbangan ----------
  const BATAS_SENDI = {
    kakiKiriX: [-2.2, 1.2], kakiKananX: [-2.2, 1.2],
    lututKiriX: [-0.08, 2.45], lututKananX: [-0.08, 2.45],
    bahuKiriX: [-3.1, 3.1], bahuKananX: [-3.1, 3.1],
    sikuKiriX: [-2.6, 0.12], sikuKananX: [-2.6, 0.12],
    kepalaX: [-0.85, 0.95], kepalaY: [-1.35, 1.35], kepalaZ: [-0.7, 0.7],
    badanX: [-0.5, 1.15], badanY: [-1.1, 1.1], badanZ: [-0.65, 0.65],
    pergelanganKakiKiriX: [-1.1, 1.1], pergelanganKakiKananX: [-1.1, 1.1],
  };
  function batasiSendi(pose) {
    const keluar = Object.assign({}, pose), dilanggar = [];
    for (const [k, [mn, mx]] of Object.entries(BATAS_SENDI)) {
      if (keluar[k] == null) continue;
      if (keluar[k] < mn || keluar[k] > mx) {
        dilanggar.push({ sendi: k, nilai: keluar[k], batas: [mn, mx] });
        keluar[k] = jepit(keluar[k], mn, mx);
      }
    }
    return { pose: keluar, dilanggar };
  }
  // Pusat gravitasi kasar relatif root: bergeser ke kaki tumpu saat jalan,
  // ke depan saat lari/membungkuk, kompensasi lawan saat mengangkat beban.
  function pusatGravitasi(sinyal) {
    const v = sinyal.kecepatan || 0;
    const fase = sinyal.fase || 0;
    return {
      x: Math.sin(fase) * 0.055 * jepit(Math.abs(v) / 1.55, 0, 1.4),
      y: DIM.pinggulY + 0.42 - (sinyal.membungkuk ? 0.14 : 0),
      z: jepit(v * 0.045, -0.06, 0.17) + (sinyal.membungkuk ? 0.16 : 0)
        - (sinyal.beban ? 0.07 : 0),
    };
  }

  // ---------- state machine gerakan ----------
  const TRANSISI_SAH = {
    idle: ['idle', 'jalan', 'berbelok', 'duduk', 'reaching', 'lompat', 'sandar'],
    jalan: ['jalan', 'lari', 'berhenti', 'berbelok', 'idle', 'lompat', 'reaching'],
    lari: ['lari', 'jalan', 'berhenti', 'lompat'],
    berhenti: ['berhenti', 'idle', 'jalan', 'berbelok'],
    berbelok: ['berbelok', 'idle', 'jalan', 'duduk'],
    lompat: ['lompat', 'jatuh'],
    jatuh: ['jatuh', 'mendarat'],
    mendarat: ['mendarat', 'idle', 'jalan', 'lari'],
    duduk: ['duduk', 'berdiri', 'idle'],
    berdiri: ['berdiri', 'idle', 'jalan'],
    sandar: ['sandar', 'idle', 'jalan'],
    reaching: ['reaching', 'grabbing', 'idle'],
    grabbing: ['grabbing', 'holding', 'releasing'],
    holding: ['holding', 'releasing', 'jalan', 'idle'],
    releasing: ['releasing', 'idle', 'jalan'],
  };
  class MesinKeadaan {
    constructor() { this.state = 'idle'; this.sebelum = 'idle'; this.blend = 1; this.waktuState = 0; this.riwayat = []; }
    reset() { this.state = 'idle'; this.sebelum = 'idle'; this.blend = 1; this.waktuState = 0; }
    // sinyal: {kecepatan, kecepatanVertikal, diTanah, postur, gesture,
    //          interaksi, belok} -> {state, blend, sah}
    update(sinyal, dt) {
      dt = Math.min(dt || 1 / 30, 0.1);
      this.waktuState += dt;
      this.blend = Math.min(1, this.blend + dt / 0.28);   // blend ~0.28 dtk
      const v = Math.abs(sinyal.kecepatan || 0);
      let mau = this.state;
      if (sinyal.interaksi === 'duduk' || sinyal.postur === 'duduk' || sinyal.postur === 'duduk-sedih') mau = 'duduk';
      else if (sinyal.interaksi === 'sandar' || sinyal.postur === 'bersandar') mau = 'sandar';
      else if (sinyal.interaksi === 'ambil') mau = (this.state === 'grabbing' || this.state === 'holding' || this.waktuState >= 0.45) ? 'grabbing' : 'reaching';
      else if (sinyal.interaksi === 'pegang') mau = 'holding';
      else if (sinyal.interaksi === 'lepas') mau = 'releasing';
      else if (sinyal.diTanah === false)
        mau = (sinyal.kecepatanVertikal || 0) > 0.4 ? 'lompat' : 'jatuh';
      else if (this.state === 'jatuh' && sinyal.diTanah) mau = 'mendarat';
      else if (this.state === 'mendarat' && this.waktuState < 0.32) mau = 'mendarat';
      else if (this.state === 'duduk' && sinyal.postur === 'berdiri') mau = 'berdiri';
      else if (this.state === 'berdiri' && this.waktuState < 0.4) mau = 'berdiri';
      else if (v > 2.3) mau = 'lari';
      else if (v > 0.22) mau = 'jalan';
      else if ((this.state === 'jalan' || this.state === 'lari') && v > 0.03) mau = 'berhenti';
      else if (Math.abs(sinyal.belok || 0) > 0.9 && v <= 0.22) mau = 'berbelok';
      else if (this.state === 'berhenti' && this.waktuState < 0.3) mau = 'berhenti';
      else mau = 'idle';
      let sah = true;
      if (mau !== this.state) {
        sah = (TRANSISI_SAH[this.state] || []).includes(mau);
        this.riwayat.push({ dari: this.state, ke: mau, sah });
        if (this.riwayat.length > 40) this.riwayat.shift();
        this.sebelum = this.state; this.state = mau;
        this.blend = 0; this.waktuState = 0;
      }
      return { state: this.state, sebelum: this.sebelum, blend: halus(this.blend), sah };
    }
  }

  // ---------- interaksi lingkungan ----------
  // aksi.interaksi = {jenis, titik:[x,z], tinggi, hadap, properti, ke:[x,z]}
  // Mengembalikan koreksi pose/posisi yang harus diterapkan app.
  function koreksiInteraksi(interaksi, posKarakter) {
    if (!interaksi || !interaksi.jenis) return null;
    const titik = interaksi.titik || [posKarakter.x, posKarakter.z];
    const tinggi = interaksi.tinggi == null ? 0.55 : interaksi.tinggi;
    switch (interaksi.jenis) {
      case 'duduk':   // pinggul di permukaan kursi: root y = tinggi - 0.355
        return { pos: { x: titik[0], y: tinggi - 0.355, z: titik[1] },
          postur: 'duduk', hadap: interaksi.hadap, kontak: 'kursi' };
      case 'meja':    // tangan kanan menempel permukaan meja
        return { tanganTarget: { x: titik[0], y: tinggi, z: titik[1] }, kontak: 'meja' };
      case 'sandar':  // punggung/bahu kontak dinding di titik
        return { pos: { x: titik[0], y: 0, z: titik[1] }, postur: 'bersandar',
          hadap: interaksi.hadap, kontak: 'dinding' };
      case 'pintu':   // tangan ke handle (tinggi handle ~1.05)
        return { tanganTarget: { x: titik[0], y: interaksi.tinggiHandle || 1.05, z: titik[1] },
          kontak: 'handle pintu' };
      case 'ambil':   // reach -> grab -> attachment properti ke tangan
        return { tanganTarget: { x: titik[0], y: tinggi, z: titik[1] },
          properti: interaksi.properti || null, kontak: 'objek' };
      case 'pegang':
        return { properti: interaksi.properti || null, kontak: 'objek' };
      case 'lepas':
        return { properti: null, kontak: null };
      case 'tangga':
        return { pos: { x: titik[0], y: tinggi, z: titik[1] }, kontak: 'anak tangga' };
      case 'dorong':  // dua tangan di benda, badan condong ke arah dorong
        return { tanganTarget: { x: titik[0], y: tinggi, z: titik[1] },
          duaTangan: true, condong: 0.32, kontak: 'benda didorong' };
      default:
        return null;
    }
  }

  // ---------- validator timeline ----------
  /*
   * frames: [{t, pemeran:{id:{pos,hadap,anim,postur,gesture,pose,
   *   kakiKiri,kakiKanan,tanganKanan,kepala,cut}}}]
   * opsi: {permukaan, penghalang, interaksi:[{pemeran,jenis,titik,tinggi,
   *   mulai,selesai}]}
   * Masalah yang berurutan digabung jadi satu entri (timestamp awal).
   */
  function validasiTimeline(frames, opsi) {
    opsi = opsi || {};
    const permukaan = opsi.permukaan || [], penghalang = opsi.penghalang || [];
    const masalah = [];
    const aktif = new Map();   // kunci -> entri yang sedang berlangsung
    function laporkan(kunci, entri, t) {
      if (aktif.has(kunci)) { aktif.get(kunci).selesai = t; return; }
      entri.mulai = t; entri.selesai = t;
      masalah.push(entri); aktif.set(kunci, entri);
    }
    function bersih(kunci) { aktif.delete(kunci); }
    const ids = frames.length ? Object.keys(frames[0].pemeran || {}) : [];
    for (let f = 0; f < frames.length; f++) {
      const fr = frames[f], sbl = frames[f - 1];
      const dt = sbl ? Math.max(1e-4, fr.t - sbl.t) : 1 / 30;
      for (const id of ids) {
        const k = fr.pemeran[id]; if (!k || !k.pos) continue;
        const ks = sbl && sbl.pemeran[id];
        const tanah = tinggiTanah(k.pos.x, k.pos.z, permukaan);
        const duduk = ['duduk', 'duduk-sedih', 'duduk-lantai', 'duduk-sila', 'duduk-selonjor'].includes(k.postur);
        const tiduran = k.postur === 'tiduran';
        // floating / floor penetration (root di atas tanah tanpa lompat)
        const melompat = k.gesture === 'lompat' || k.gesture === 'lompat-kegirangan' || k.anim === 'lompat';
        if (!duduk && !tiduran && !melompat) {
          if (k.pos.y - tanah > 0.14)
            laporkan(id + ':floating', { jenis: 'floating', pemeran: id, bagian: 'kaki',
              keparahan: k.pos.y - tanah > 0.4 ? 'tinggi' : 'sedang',
              pesan: `${id} melayang ${(k.pos.y - tanah).toFixed(2)} di atas permukaan`,
              autofix: { jenis: 'turunkan-y', y: tanah } }, fr.t);
          else bersih(id + ':floating');
          if (k.pos.y - tanah < -0.06)
            laporkan(id + ':floor', { jenis: 'floor-penetration', pemeran: id, bagian: 'kaki',
              keparahan: 'tinggi',
              pesan: `${id} menembus lantai ${(tanah - k.pos.y).toFixed(2)}`,
              autofix: { jenis: 'naikkan-y', y: tanah } }, fr.t);
          else bersih(id + ':floor');
        }
        // wall penetration: AABB badan vs penghalang
        let tembus = null;
        for (const kotak of penghalang) {
          const tinggiKotak = kotak.tinggi == null ? 3 : kotak.tinggi;
          if (k.pos.y >= tinggiKotak) continue;
          if (Math.abs(k.pos.x - (kotak.x || 0)) < (kotak.w || 1) / 2 + DIM.radiusBadan * 0.8 &&
              Math.abs(k.pos.z - (kotak.z || 0)) < (kotak.d || 1) / 2 + DIM.radiusBadan * 0.8)
            tembus = kotak;
        }
        if (tembus)
          laporkan(id + ':wall:' + (tembus.nama || ''), { jenis: 'wall-penetration', pemeran: id,
            bagian: 'badan', keparahan: 'tinggi',
            pesan: `${id} menembus ${tembus.nama || 'penghalang'}`,
            autofix: { jenis: 'geser-keluar', penghalang: tembus.nama || null } }, fr.t);
        else for (const kunci of [...aktif.keys()])
          if (kunci.startsWith(id + ':wall:')) bersih(kunci);
        // rotasi sendi mustahil
        if (k.pose) {
          const { dilanggar } = batasiSendi(k.pose);
          for (const d of dilanggar)
            laporkan(id + ':sendi:' + d.sendi, { jenis: 'joint-rotation', pemeran: id,
              bagian: d.sendi, keparahan: 'sedang',
              pesan: `${id} sendi ${d.sendi} ${d.nilai.toFixed(2)} di luar batas ${d.batas.join('..')}`,
              autofix: { jenis: 'batasi-sendi', sendi: d.sendi } }, fr.t);
          for (const kunci of [...aktif.keys()])
            if (kunci.startsWith(id + ':sendi:') &&
                !dilanggar.some(d => kunci.endsWith(d.sendi))) bersih(kunci);
        }
        if (ks && ks.pos && !k.cut) {
          const dx = k.pos.x - ks.pos.x, dz = k.pos.z - ks.pos.z;
          const jarak = Math.hypot(dx, dz), v = jarak / dt;
          // teleport
          if (jarak > 0.9)
            laporkan(id + ':teleport', { jenis: 'teleport', pemeran: id, bagian: 'root',
              keparahan: 'tinggi',
              pesan: `${id} berpindah ${jarak.toFixed(2)} dalam satu frame`,
              autofix: { jenis: 'jadikan-jalan', durasi: Math.max(0.6, jarak / 1.55) } }, fr.t);
          else bersih(id + ':teleport');
          // akselerasi tidak natural (butuh 2 frame sebelumnya)
          const ks2 = frames[f - 2] && frames[f - 2].pemeran[id];
          if (ks2 && ks2.pos && !ks.cut) {
            const vSbl = Math.hypot(ks.pos.x - ks2.pos.x, ks.pos.z - ks2.pos.z) / dt;
            const aks = Math.abs(v - vSbl) / dt;
            if (aks > 22 && v > 0.4)
              laporkan(id + ':akselerasi', { jenis: 'unnatural-acceleration', pemeran: id,
                bagian: 'root', keparahan: 'rendah',
                pesan: `${id} akselerasi ${aks.toFixed(1)} u/dtk²`,
                autofix: { jenis: 'haluskan-durasi' } }, fr.t);
            else bersih(id + ':akselerasi');
          }
          // root motion mismatch: bergerak tapi animasi bukan jalan/lari,
          // atau jalan di tempat
          const animGerak = k.anim === 'jalan' || k.anim === 'lari';
          if (v > 0.85 && !animGerak && !duduk)
            laporkan(id + ':rootmismatch', { jenis: 'root-motion-mismatch', pemeran: id,
              bagian: 'kaki', keparahan: 'sedang',
              pesan: `${id} berpindah ${v.toFixed(2)} u/dtk tapi animasi ${k.anim}`,
              autofix: { jenis: 'samakan-animasi', animasi: v > 2.3 ? 'lari' : 'jalan' } }, fr.t);
          else bersih(id + ':rootmismatch');
          // foot sliding: kaki stance bergeser terhadap tanah
          for (const sisi of ['kakiKiri', 'kakiKanan']) {
            const kaki = k[sisi], kakiS = ks[sisi];
            const belokTajam = ks.hadap !== undefined && k.hadap !== undefined &&
              Math.abs(k.hadap - ks.hadap) / dt > 0.9;
            if (kaki && kakiS && kaki.stance && kakiS.stance && !belokTajam) {
              const geser = Math.hypot(kaki.x - kakiS.x, kaki.z - kakiS.z) / dt;
              if (geser > 0.55)
                laporkan(id + ':sliding:' + sisi, { jenis: 'foot-sliding', pemeran: id,
                  bagian: sisi, keparahan: geser > 1.2 ? 'tinggi' : 'sedang',
                  pesan: `${id} ${sisi} stance bergeser ${geser.toFixed(2)} u/dtk`,
                  autofix: { jenis: 'kunci-kaki' } }, fr.t);
              else bersih(id + ':sliding:' + sisi);
            } else bersih(id + ':sliding:' + sisi);
            // floating feet: kedua kaki di atas tanah saat jalan normal
            if (kaki && animGerak && k.anim === 'jalan') {
              const tanahKaki = tinggiTanah(kaki.x, kaki.z, permukaan);
              if (kaki.y - tanahKaki > 0.3 && k[sisi === 'kakiKiri' ? 'kakiKanan' : 'kakiKiri'] &&
                  k[sisi === 'kakiKiri' ? 'kakiKanan' : 'kakiKiri'].y -
                    tinggiTanah(k[sisi === 'kakiKiri' ? 'kakiKanan' : 'kakiKiri'].x,
                      k[sisi === 'kakiKiri' ? 'kakiKanan' : 'kakiKiri'].z, permukaan) > 0.3)
                laporkan(id + ':floating-feet', { jenis: 'floating-feet', pemeran: id,
                  bagian: 'kedua kaki', keparahan: 'sedang',
                  pesan: `${id} kedua kaki melayang saat jalan normal`,
                  autofix: { jenis: 'turunkan-y', y: tanah } }, fr.t);
              else bersih(id + ':floating-feet');
            }
          }
          // transisi animasi mendadak jalan<->idle tanpa berhenti
          if (ks.anim && k.anim && ks.anim !== k.anim &&
              ((ks.anim === 'lari' && k.anim === 'idle') || (ks.anim === 'idle' && k.anim === 'lari')))
            laporkan(id + ':transisi:' + Math.round(fr.t * 10), {
              jenis: 'unnatural-transition', pemeran: id, bagian: 'state',
              keparahan: 'rendah',
              pesan: `${id} transisi ${ks.anim} → ${k.anim} tanpa fase antara`,
              autofix: { jenis: 'tambah-fase-berhenti' } }, fr.t);
        }
      }
      // body intersection antarkarakter
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        const a = fr.pemeran[ids[i]], b = fr.pemeran[ids[j]];
        if (!a || !b || !a.pos || !b.pos) continue;
        const kunci = 'interseksi:' + ids[i] + ':' + ids[j];
        const d = Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
        if (d < 0.44 && Math.abs(a.pos.y - b.pos.y) < 1.2)
          laporkan(kunci, { jenis: 'body-intersection', pemeran: ids[i] + ' & ' + ids[j],
            bagian: 'badan', keparahan: d < 0.28 ? 'tinggi' : 'sedang',
            pesan: `${ids[i]} dan ${ids[j]} bertumpuk (jarak ${d.toFixed(2)})`,
            autofix: { jenis: 'pisahkan', jarak: 0.62 } }, fr.t);
        else bersih(kunci);
      }
    }
    // kontak objek salah: interaksi aktif tapi tangan jauh dari titik
    for (const inter of opsi.interaksi || []) {
      const fr = frames.find(x => x.t >= inter.mulai && x.t <= inter.selesai);
      if (!fr) continue;
      const k = fr.pemeran[inter.pemeran];
      if (!k || !k.tanganKanan || !inter.titik) continue;
      const d = Math.hypot(k.tanganKanan.x - inter.titik[0],
        k.tanganKanan.y - (inter.tinggi == null ? 0.8 : inter.tinggi),
        k.tanganKanan.z - inter.titik[1]);
      if (d > 0.45)
        masalah.push({ jenis: 'object-contact', pemeran: inter.pemeran, bagian: 'tanganKanan',
          keparahan: 'sedang', mulai: inter.mulai, selesai: inter.selesai,
          pesan: `${inter.pemeran} interaksi ${inter.jenis} tapi tangan ${d.toFixed(2)} dari titik kontak`,
          autofix: { jenis: 'dekatkan-ke-titik', titik: inter.titik } });
    }
    masalah.sort((a, b) => a.mulai - b.mulai);
    return masalah;
  }


  // ---------- capsule collider & registrasi lingkungan ----------
  const RADIUS_KAPSUL = 0.34;
  function buatColliderKarakter(pos, opsi) {
    opsi = opsi || {};
    return { jenis: 'capsule', x: pos.x, y: pos.y || 0, z: pos.z,
      radius: opsi.radius || RADIUS_KAPSUL,
      tinggi: opsi.tinggi || DIM.tinggi, id: opsi.id || null };
  }
  // Collider lingkungan dari daftar objek: menerima {x,z,w,d,tinggi,
  // solid,nama} atau bounding box {min:{x,y,z},max:{x,y,z},solid,nama}.
  // solid===false = dekorasi, tidak menghalangi.
  function colliderDariObjek(daftar) {
    const hasil = [];
    for (const o of daftar || []) {
      if (!o || o.solid === false) continue;
      if (o.min && o.max) {
        hasil.push({ x: (o.min.x + o.max.x) / 2, z: (o.min.z + o.max.z) / 2,
          w: Math.max(0.05, o.max.x - o.min.x), d: Math.max(0.05, o.max.z - o.min.z),
          tinggi: Math.max(0.05, (o.max.y || 0) - (o.min.y || 0)),
          y0: o.min.y || 0, nama: o.nama || 'objek', solid: true });
      } else if (typeof o.x === 'number' && typeof o.z === 'number') {
        hasil.push({ x: o.x, z: o.z, w: o.w || 1, d: o.d || 1,
          tinggi: o.tinggi == null ? 3 : o.tinggi, y0: o.y0 || 0,
          nama: o.nama || 'penghalang', solid: true });
      }
    }
    return hasil;
  }
  // Registrasi lengkap: bawaan panggung + manual naskah
  // (fisik.penghalang & fisik.collider), yang solid:false dibuang.
  function daftarColliderLingkungan(naskah, panggung, objekTambahan) {
    const f = (naskah && naskah.fisik) || {};
    const mentah = [];
    if (f.penghalangBawaan !== false && PENGHALANG_PANGGUNG[panggung])
      mentah.push(...PENGHALANG_PANGGUNG[panggung]);
    if (Array.isArray(f.penghalang)) mentah.push(...f.penghalang);
    if (Array.isArray(f.collider)) mentah.push(...f.collider);
    if (Array.isArray(objekTambahan)) mentah.push(...objekTambahan);
    return colliderDariObjek(mentah);
  }
  function titikDiDalamPenghalang(x, z, penghalang, radius, y) {
    radius = radius || 0; y = y || 0;
    for (const k of penghalang || []) {
      if (k.solid === false) continue;
      const tinggiKotak = k.tinggi == null ? 3 : k.tinggi;
      if (y >= (k.y0 || 0) + tinggiKotak) continue;
      if (Math.abs(x - (k.x || 0)) < (k.w || 1) / 2 + radius &&
          Math.abs(z - (k.z || 0)) < (k.d || 1) / 2 + radius) return k;
    }
    return null;
  }
  // Segmen bebas bila tidak memotong AABB yang diperbesar radius kapsul.
  function segmenBebas(a, b, penghalang, radius) {
    radius = radius == null ? RADIUS_KAPSUL : radius;
    const langkah = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.07));
    for (let i = 0; i <= langkah; i++) {
      const t = i / langkah;
      if (titikDiDalamPenghalang(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t,
          penghalang, radius)) return false;
    }
    return true;
  }

  // ---------- smart pathfinding A* di grid ----------
  // Grid 0.25 satuan, penghalang diperbesar radius kapsul sehingga celah
  // yang lebih sempit dari diameter karakter otomatis tertutup.
  function cariJalur(dari, ke, penghalang, opsi) {
    opsi = opsi || {};
    // margin clearance: jalur tidak mepet permukaan (titik jalur yang
    // hanya 0.01 dari collider membuat pure-pursuit memotong sudut dan
    // karakter terjepit di pojok). Celah yang memang sempit dicoba lagi
    // tanpa margin sebelum dinyatakan unreachable.
    const margin = opsi.margin == null ? 0.06 : opsi.margin;
    const hasil = cariJalurInti(dari, ke, penghalang, opsi, margin);
    if (hasil.status === 'unreachable' && margin > 0 &&
        !hasil.penghalangTujuan)
      return cariJalurInti(dari, ke, penghalang, opsi, 0);
    return hasil;
  }
  function cariJalurInti(dari, ke, penghalang, opsi, margin) {
    const radius = (opsi.radius == null ? RADIUS_KAPSUL : opsi.radius) + margin;
    const sel = opsi.sel || 0.25;
    const batas = opsi.batas || 9.5;
    const solid = (penghalang || []).filter(k => k.solid !== false);
    const tujuanDiDalam = titikDiDalamPenghalang(ke.x, ke.z, solid, radius - margin);
    if (!tujuanDiDalam && segmenBebas(dari, ke, solid, radius))
      return { status: 'ok', jalur: [{ x: dari.x, z: dari.z }, { x: ke.x, z: ke.z }],
        panjang: Math.hypot(ke.x - dari.x, ke.z - dari.z) };
    const N = Math.floor(batas * 2 / sel) + 1;
    const keSel = v => Math.round((v + batas) / sel);
    const keDunia = i => i * sel - batas;
    const bebas = new Uint8Array(N * N).fill(1);
    for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++)
      if (titikDiDalamPenghalang(keDunia(ix), keDunia(iz), solid, radius))
        bebas[iz * N + ix] = 0;
    const selBebasTerdekat = (x, z) => {
      let bx = jepit(keSel(x), 0, N - 1), bz = jepit(keSel(z), 0, N - 1);
      if (bebas[bz * N + bx]) return [bx, bz];
      for (let r = 1; r < N; r++)
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const ix = bx + dx, iz = bz + dz;
          if (ix >= 0 && iz >= 0 && ix < N && iz < N && bebas[iz * N + ix])
            return [ix, iz];
        }
      return null;
    };
    const awal = selBebasTerdekat(dari.x, dari.z);
    let akhir = selBebasTerdekat(ke.x, ke.z);
    if (tujuanDiDalam && akhir) {
      // berhenti di sisi datang: sel bebas dekat tujuan yang paling
      // dekat ke titik awal, bukan memutar ke sisi lain penghalang
      let terbaik = akhir, skorTerbaik = Infinity;
      for (let iz = 0; iz < N; iz++) for (let ix = 0; ix < N; ix++) {
        if (!bebas[iz * N + ix]) continue;
        const wx = keDunia(ix), wz = keDunia(iz);
        const dTujuan = Math.hypot(wx - ke.x, wz - ke.z);
        if (dTujuan > 1.6) continue;
        const skor = dTujuan * 2 + Math.hypot(wx - dari.x, wz - dari.z) * 0.35;
        if (skor < skorTerbaik) { skorTerbaik = skor; terbaik = [ix, iz]; }
      }
      akhir = terbaik;
    }
    if (!awal || !akhir) return { status: 'unreachable', jalur: [], panjang: 0 };
    const idx = (x, z) => z * N + x;
    const g = new Float64Array(N * N).fill(Infinity);
    const induk = new Int32Array(N * N).fill(-1);
    const tutup = new Uint8Array(N * N);
    const h = (x, z) => Math.hypot(x - akhir[0], z - akhir[1]);
    // binary heap sederhana [f, idx]
    const heap = [];
    const dorong = (f, i) => { heap.push([f, i]); let c = heap.length - 1;
      while (c > 0) { const p = (c - 1) >> 1;
        if (heap[p][0] <= heap[c][0]) break;
        [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
    const ambil = () => { const atas = heap[0], akhirH = heap.pop();
      if (heap.length) { heap[0] = akhirH; let c = 0;
        for (;;) { let k = c; const l = c * 2 + 1, r = l + 1;
          if (l < heap.length && heap[l][0] < heap[k][0]) k = l;
          if (r < heap.length && heap[r][0] < heap[k][0]) k = r;
          if (k === c) break; [heap[k], heap[c]] = [heap[c], heap[k]]; c = k; } }
      return atas; };
    g[idx(awal[0], awal[1])] = 0;
    dorong(h(awal[0], awal[1]), idx(awal[0], awal[1]));
    const ARAH = [[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],
      [1,1,Math.SQRT2],[1,-1,Math.SQRT2],[-1,1,Math.SQRT2],[-1,-1,Math.SQRT2]];
    let ketemu = false, terdekat = idx(awal[0], awal[1]), hTerdekat = Infinity;
    while (heap.length) {
      const [, kini] = ambil();
      if (tutup[kini]) continue;
      tutup[kini] = 1;
      const cx = kini % N, cz = Math.floor(kini / N);
      const hk = h(cx, cz);
      if (hk < hTerdekat) { hTerdekat = hk; terdekat = kini; }
      if (cx === akhir[0] && cz === akhir[1]) { ketemu = true; break; }
      for (const [dx, dz, biaya] of ARAH) {
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
        const ni = idx(nx, nz);
        if (!bebas[ni] || tutup[ni]) continue;
        // diagonal tidak boleh memotong sudut penghalang
        if (dx && dz && (!bebas[idx(cx + dx, cz)] || !bebas[idx(cx, cz + dz)])) continue;
        const ng = g[kini] + biaya;
        if (ng < g[ni]) { g[ni] = ng; induk[ni] = kini; dorong(ng + h(nx, nz), ni); }
      }
    }
    const tujuanSel = ketemu ? idx(akhir[0], akhir[1]) : terdekat;
    const titikBalik = [];
    for (let c = tujuanSel; c !== -1; c = induk[c])
      titikBalik.push({ x: keDunia(c % N), z: keDunia(Math.floor(c / N)) });
    titikBalik.reverse();
    // string-pulling: buang titik yang garis lurusnya bebas
    const kasar = [{ x: dari.x, z: dari.z }, ...titikBalik];
    if (ketemu && !tujuanDiDalam) kasar.push({ x: ke.x, z: ke.z });
    const jalur = [kasar[0]];
    let jangkar = 0;
    for (let i = 2; i < kasar.length; i++) {
      if (!segmenBebas(kasar[jangkar], kasar[i], solid, radius)) {
        jalur.push(kasar[i - 1]); jangkar = i - 1;
      }
    }
    if (kasar.length > 1) jalur.push(kasar[kasar.length - 1]);
    let panjang = 0;
    for (let i = 1; i < jalur.length; i++)
      panjang += Math.hypot(jalur[i].x - jalur[i - 1].x, jalur[i].z - jalur[i - 1].z);
    // tujuan di dalam penghalang / tidak terhubung = unreachable,
    // jalur hanya sampai titik bebas terdekat (berhenti sebelum menembus)
    const status = ketemu && !tujuanDiDalam ? 'ok' : 'unreachable';
    return { status, jalur, panjang,
      penghalangTujuan: tujuanDiDalam ? (tujuanDiDalam.nama || 'penghalang') : null,
      penyebab: status === 'ok' ? null
        : tujuanDiDalam
          ? 'tujuan di dalam penghalang: ' + (tujuanDiDalam.nama || 'penghalang')
          : 'tidak ada jalur bebas (terkurung atau celah lebih sempit dari badan)' };
  }
  // Posisi di sepanjang polyline jalur pada jarak busur s.
  function posisiDiJalur(jalur, s) {
    if (!jalur || !jalur.length) return null;
    if (jalur.length === 1) return { x: jalur[0].x, z: jalur[0].z, hadap: 0, segmen: 0 };
    let sisa = Math.max(0, s);
    for (let i = 1; i < jalur.length; i++) {
      const a = jalur[i - 1], b = jalur[i];
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (sisa <= d || i === jalur.length - 1) {
        const t = d < 1e-9 ? 0 : jepit(sisa / d, 0, 1);
        return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t,
          hadap: Math.atan2(b.x - a.x, b.z - a.z), segmen: i - 1 };
      }
      sisa -= d;
    }
  }


  // ---------- stuck detection, recovery & replanning dinamis (v2.0) ----------
  /*
   * PelacakMacet: membedakan "berhenti sengaja" dari "tersangkut".
   * STUCK hanya bila SEMUA terpenuhi selama jendela waktu: ada perintah
   * jalan, tujuan belum sampai & masih jauh, perpindahan berarti kecil
   * (atau kemajuan ke tujuan kecil), dan tabrakan/tertahan berulang.
   * Tanpa perintah jalan = diam sengaja, tidak pernah STUCK.
   * update({pos, tujuan, perintahJalan, tabrak|kontak|tertahan, sampai, dt})
   *   -> {status:'bergerak'|'diam'|'sampai'|'STUCK', macet, ...}
   */
  class PelacakMacet {
    constructor(opsi) {
      opsi = opsi || {};
      this.jendela = opsi.jendela || 0.9;          // detik pengamatan
      this.ambangGerak = opsi.ambangGerak || 0.07; // perpindahan berarti min
      this.ambangKemajuan = opsi.ambangKemajuan || 0.05;
      this.ambangTabrak = opsi.ambangTabrak || 3;  // frame tabrakan min
      this.reset();
    }
    reset() {
      this.jangkar = null; this.waktu = 0; this.frameTabrak = 0;
      this.frameTotal = 0; this.jarakAwal = null; this.macet = false;
      this.posMacet = null;
      this.penyebab = null;
    }
    update(sinyal) {
      const dt = jepit(sinyal.dt || 1 / 30, 0.001, 0.25);
      const pos = sinyal.pos, tujuan = sinyal.tujuan;
      const jarakTujuan = tujuan
        ? Math.hypot(tujuan.x - pos.x, tujuan.z - pos.z) : 0;
      if (sinyal.sampai || (tujuan && jarakTujuan <= 0.07)) {
        this.reset();
        return { status: 'sampai', macet: false, jarakTujuan };
      }
      if (!sinyal.perintahJalan) {                 // berhenti sengaja
        this.reset();
        return { status: 'diam', macet: false, jarakTujuan };
      }
      const adaTabrakAwal = sinyal.tertahan ||
        (sinyal.tabrak && sinyal.tabrak.length) ||
        (sinyal.kontak && sinyal.kontak.length);
      if (this.macet && this.posMacet) {
        // STUCK terkunci sampai benar-benar bergerak berarti lagi
        const lolos = Math.hypot(pos.x - this.posMacet.x,
          pos.z - this.posMacet.z) > this.ambangGerak * 2;
        if (!lolos && adaTabrakAwal)
          return { status: 'STUCK', macet: true, jarakTujuan,
            penyebab: this.penyebab };
        this.macet = false; this.posMacet = null; this.jangkar = null;
      }
      if (!this.jangkar) {
        this.jangkar = { x: pos.x, z: pos.z };
        this.jarakAwal = jarakTujuan;
        this.waktu = 0; this.frameTabrak = 0; this.frameTotal = 0;
      }
      this.waktu += dt; this.frameTotal++;
      const adaTabrak = sinyal.tertahan ||
        (sinyal.tabrak && sinyal.tabrak.length) ||
        (sinyal.kontak && sinyal.kontak.length);
      if (adaTabrak) this.frameTabrak++;
      const perpindahan = Math.hypot(pos.x - this.jangkar.x, pos.z - this.jangkar.z);
      const kemajuan = this.jarakAwal - jarakTujuan;
      if (this.waktu >= this.jendela) {
        const diamBerarti = perpindahan < this.ambangGerak;
        const takMaju = kemajuan < this.ambangKemajuan &&
          this.frameTabrak >= Math.max(this.ambangTabrak, this.frameTotal * 0.5);
        if ((diamBerarti && this.frameTabrak >= this.ambangTabrak) || takMaju) {
          this.macet = true;
          const nama = (sinyal.tabrak && sinyal.tabrak[0]) ||
            (sinyal.kontak && sinyal.kontak[0] && sinyal.kontak[0].penghalang) ||
            'penghalang';
          this.penyebab = 'tersangkut di ' + nama +
            ' (bergerak ' + perpindahan.toFixed(2) + ' dalam ' +
            this.waktu.toFixed(1) + ' dtk, tujuan masih ' +
            jarakTujuan.toFixed(2) + ')';
          const hasil = { status: 'STUCK', macet: true, jarakTujuan,
            perpindahan, kemajuan, frameTabrak: this.frameTabrak,
            penyebab: this.penyebab };
          this.posMacet = { x: pos.x, z: pos.z };
          this.jangkar = null;                     // jendela berikutnya segar
          return hasil;
        }
        // bergerak berarti: jangkar digeser, bukan macet
        this.jangkar = { x: pos.x, z: pos.z };
        this.jarakAwal = jarakTujuan;
        this.waktu = 0; this.frameTabrak = 0; this.frameTotal = 0;
        this.macet = false;
      }
      return { status: 'bergerak', macet: false, jarakTujuan,
        perpindahan, kemajuan, frameTabrak: this.frameTabrak };
    }
  }
  // Periksa jalur yang sudah direncanakan terhadap penghalang BARU
  // (objek berpindah menutup jalur / pintu dibuka): segmen mana yang
  // kini terhalang dan oleh apa.
  function periksaJalur(jalur, penghalangBaru, opsi) {
    opsi = opsi || {};
    const radius = opsi.radius == null ? RADIUS_KAPSUL : opsi.radius;
    const solid = (penghalangBaru || []).filter(k => k.solid !== false);
    const segmenTerhalang = [], namaPenghalang = [];
    let titikHalang = null;
    for (let i = 1; i < (jalur || []).length; i++) {
      const a = jalur[i - 1], b = jalur[i];
      const langkah = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.07));
      for (let j = 0; j <= langkah; j++) {
        const t = j / langkah;
        const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        const kena = titikDiDalamPenghalang(x, z, solid, radius);
        if (kena) {
          if (!segmenTerhalang.includes(i - 1)) segmenTerhalang.push(i - 1);
          const nama = kena.nama || 'penghalang';
          if (!namaPenghalang.includes(nama)) namaPenghalang.push(nama);
          if (!titikHalang) titikHalang = { x, z, penghalang: nama };
          break;
        }
      }
    }
    return { aman: segmenTerhalang.length === 0,
      terhalang: segmenTerhalang.length > 0,
      segmenTerhalang, penghalang: namaPenghalang, titikHalang };
  }
  /*
   * Rencanakan ulang dari posisi kini. Urutan: jalur langsung -> jalur
   * alternatif aman (titik pendekatan di sekeliling tujuan bila tujuan
   * sendiri di dalam penghalang) -> unreachable + penyebab.
   * Tanpa teleport: jalur selalu mulai dari posisi kini.
   */
  function rencanakanUlang(dari, tujuan, penghalang, opsi) {
    opsi = opsi || {};
    const hasil = cariJalur(dari, tujuan, penghalang, opsi);
    if (hasil.status === 'ok')
      return Object.assign({}, hasil, { alternatif: false, penyebab: null });
    // alternatif aman: berhenti di titik bebas terdekat ke tujuan
    const radius = opsi.radius == null ? RADIUS_KAPSUL : opsi.radius;
    let terbaik = null;
    for (const r of [0.75, 1.1, 1.5]) {
      for (let a = 0; a < 12; a++) {
        const sudut = a / 12 * Math.PI * 2;
        const calon = { x: tujuan.x + Math.sin(sudut) * r,
          z: tujuan.z + Math.cos(sudut) * r };
        if (titikDiDalamPenghalang(calon.x, calon.z, penghalang, radius)) continue;
        const h = cariJalur(dari, calon, penghalang, opsi);
        if (h.status !== 'ok') continue;
        const skor = r + h.panjang * 0.05;
        if (!terbaik || skor < terbaik.skor)
          terbaik = { skor, jalur: h.jalur, panjang: h.panjang, titik: calon };
      }
      if (terbaik) break;
    }
    if (terbaik && opsi.terimaAlternatif !== false)
      return { status: 'alternatif', jalur: terbaik.jalur,
        panjang: terbaik.panjang, alternatif: true,
        titikBerhenti: terbaik.titik,
        penyebab: hasil.penyebab };
    return { status: 'unreachable', jalur: hasil.jalur,
      panjang: hasil.panjang, alternatif: false,
      penghalangTujuan: hasil.penghalangTujuan || null,
      penyebab: hasil.penyebab || 'tidak ada jalur bebas' };
  }
  // Titik kejar (pure pursuit) di polyline: proyeksi posisi kini lalu
  // maju sejauh jarakPandang — belokan halus, tidak memotong sudut
  // penghalang seperti mengejar waypoint jauh secara membabi buta.
  function titikKejarJalur(jalur, pos, jarakPandang) {
    if (!jalur || !jalur.length) return null;
    if (jalur.length === 1) return { x: jalur[0].x, z: jalur[0].z, s: 0, sisa: 0 };
    let sTerbaik = 0, dTerbaik = Infinity, sAkum = 0, total = 0;
    const segmen = [];
    for (let i = 1; i < jalur.length; i++) {
      const a = jalur[i - 1], b = jalur[i];
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      segmen.push({ a, b, d, s0: sAkum }); sAkum += d; total += d;
    }
    for (const sg of segmen) {
      const t = sg.d < 1e-9 ? 0 : jepit(
        ((pos.x - sg.a.x) * (sg.b.x - sg.a.x) +
         (pos.z - sg.a.z) * (sg.b.z - sg.a.z)) / (sg.d * sg.d), 0, 1);
      const px = sg.a.x + (sg.b.x - sg.a.x) * t;
      const pz = sg.a.z + (sg.b.z - sg.a.z) * t;
      const d = Math.hypot(pos.x - px, pos.z - pz);
      if (d < dTerbaik) { dTerbaik = d; sTerbaik = sg.s0 + sg.d * t; }
    }
    const s = Math.min(total, sTerbaik + (jarakPandang || 0.4));
    const titik = posisiDiJalur(jalur, s);
    return { x: titik.x, z: titik.z, s, sisa: total - sTerbaik, total };
  }
  function tandaPenghalang(penghalang) {
    return (penghalang || []).map(k =>
      (k.nama || '') + ':' + (k.x || 0).toFixed(2) + ',' + (k.z || 0).toFixed(2) +
      ',' + (k.w || 1) + 'x' + (k.d || 1)).join(';');
  }

  // ---------- collision-aware movement (kecepatan + delta time) ----------
  /*
   * state: {x,z,y,hadap,kecepatanAktual,id?,navigasi?}; target {x,z}
   * atau jalur polyline. Mengembalikan state baru — PENTING: teruskan
   * state hasil (termasuk .navigasi) ke panggilan berikutnya, di situlah
   * pelacak macet & jalur pemulihan hidup. Animasi jalan mengikuti
   * kecepatan aktual; tertahan penghalang = kecepatan aktual turun,
   * bukan jalan di tempat.
   *
   * Urutan pemulihan otomatis saat tersangkut (tanpa teleport):
   *   1. wall sliding (sweptAABB memproyeksikan gerak ke permukaan)
   *   2. STUCK terdeteksi PelacakMacet -> hitung ulang jalur dari
   *      posisi kini (rencanakanUlang)
   *   3. jalur alternatif aman (titik pendekatan) bila tujuan di dalam
   *      penghalang
   *   4. tak ada jalur -> statusGerak 'unreachable' + penyebab, berhenti
   *      stabil (tidak bergetar, tidak mencoba tanpa batas: maks
   *      opsi.maksPercobaan, bawaan 3, per tujuan; berubah tujuan /
   *      penghalang = percobaan segar, mis. pintu dibuka)
   * Jalur aktif juga diperiksa tiap langkah terhadap penghalang kini:
   * objek berpindah menutup jalur -> replanning dinamis.
   * opsi: {penghalang, permukaan, kecepatan, radius, akselerasi,
   *        karakterLain:[{id,x,z,y}], pemulihan:true, maksPercobaan,
   *        hadapTetap, terimaAlternatif}
   * Hasil tambahan: statusGerak ('bergerak'|'diam'|'sampai'|'STUCK'|
   *   'RECOVERING'|'unreachable'), kontak[], penyebab, jalurAktif,
   *   percobaanPemulihan, macet, meluncur.
   */
  function gerakLangkah(state, target, dt, opsi) {
    opsi = opsi || {};
    dt = jepit(dt || 1 / 30, 0.001, 0.1);
    const penghalang = opsi.penghalang || [];
    const radius = opsi.radius == null ? RADIUS_KAPSUL : opsi.radius;
    const vMaks = opsi.kecepatan || 1.55;
    const pemulihan = opsi.pemulihan !== false;
    const maksPercobaan = opsi.maksPercobaan == null ? 3 : opsi.maksPercobaan;
    const jalurDiberi = Array.isArray(target) ? target : null;
    const tujuan = jalurDiberi
      ? jalurDiberi[jalurDiberi.length - 1] : target;
    const kunciTujuan = tujuan.x.toFixed(2) + ',' + tujuan.z.toFixed(2);
    const tanda = tandaPenghalang(penghalang);
    let nav = state.navigasi;
    if (!nav || nav.kunciTujuan !== kunciTujuan) {
      nav = { kunciTujuan, jalur: jalurDiberi, alternatif: false,
        pelacak: new PelacakMacet(opsi.pelacak), percobaan: 0,
        status: 'bergerak', penyebab: null, tanda, waktu: 0,
        replanTerakhir: -9, kemajuanSejakPulih: 0, posPulih: null,
        titikBerhenti: null };
    }
    if (nav.tanda !== tanda) {
      // lingkungan berubah (objek pindah / pintu dibuka): kunci
      // unreachable lama gugur, jalur aktif wajib diperiksa ulang
      nav.tanda = tanda;
      if (nav.status === 'unreachable') { nav.status = 'bergerak'; nav.percobaan = 0; }
      nav.perluPeriksa = true;
    }
    nav.waktu += dt;
    const jarakTujuan = Math.hypot(tujuan.x - state.x, tujuan.z - state.z);
    const tujuanEfektif = nav.titikBerhenti || tujuan;
    const jarakEfektif = Math.hypot(tujuanEfektif.x - state.x,
      tujuanEfektif.z - state.z);

    const buatHasil = (pos, v, vAnim, ekstra) => {
      const tanah = tinggiTanah(pos.x, pos.z, opsi.permukaan || []);
      const ySbl = state.y || 0;
      const y = Math.abs(tanah - ySbl) < 0.02 ? tanah
        : ySbl + jepit(tanah - ySbl, -3.2 * dt, 3.2 * dt);
      return Object.assign({ x: pos.x, z: pos.z, y,
        hadap: ekstra.hadap, kecepatanAktual: v, kecepatanAnimasi: vAnim,
        tertahan: !!ekstra.tertahan, tabrak: ekstra.tabrak || [],
        kontak: ekstra.kontak || [], meluncur: !!ekstra.meluncur,
        sampai: !!ekstra.sampai, macet: !!ekstra.macet,
        statusGerak: ekstra.statusGerak, penyebab: nav.penyebab,
        jalurAktif: nav.jalur, percobaanPemulihan: nav.percobaan,
        navigasi: nav, id: state.id,
        collider: buatColliderKarakter({ x: pos.x, y, z: pos.z },
          { radius, id: state.id }) }, {});
    };

    // sudah sampai (atau berhenti di titik alternatif aman)
    if (jarakEfektif <= 0.05) {
      nav.status = nav.alternatif ? 'unreachable' : 'sampai';
      if (nav.alternatif && !nav.penyebab)
        nav.penyebab = 'tujuan tidak terjangkau, berhenti di titik aman terdekat';
      return buatHasil(state, 0, 0, { hadap: state.hadap || 0,
        sampai: !nav.alternatif, statusGerak: nav.status });
    }
    // unreachable terkunci: diam stabil sampai tujuan/penghalang berubah
    if (nav.status === 'unreachable') {
      return buatHasil(state, 0, 0, { hadap: state.hadap || 0,
        statusGerak: 'unreachable', tertahan: true });
    }

    // replanning dinamis: jalur aktif kini terhalang objek yang berpindah
    let statusFrame = nav.status === 'RECOVERING' ? 'RECOVERING' : 'bergerak';
    // hanya periksa ulang bila lingkungan berubah sejak jalur dibuat;
    // memeriksa tiap frame membuat jalur memicu replan dirinya sendiri
    // saat karakter sedikit menyimpang di sudut collider
    if (pemulihan && nav.jalur && penghalang.length &&
        nav.tandaJalur !== tanda &&
        nav.waktu - nav.replanTerakhir > 0.3) {
      const periksa = periksaJalur(nav.jalur, penghalang, { radius });
      if (periksa.aman) nav.tandaJalur = tanda;
      else if (nav.percobaan < maksPercobaan) {
        const ulang = rencanakanUlang(state, tujuan, penghalang,
          { radius, terimaAlternatif: opsi.terimaAlternatif });
        nav.percobaan++; nav.replanTerakhir = nav.waktu;
        if (!nav.posPulih) nav.posPulih = { x: state.x, z: state.z };
        if (ulang.status === 'unreachable') {
          nav.status = 'unreachable'; nav.penyebab = ulang.penyebab;
          return buatHasil(state, 0, 0, { hadap: state.hadap || 0,
            statusGerak: 'unreachable', tertahan: true,
            tabrak: periksa.penghalang });
        }
        nav.jalur = ulang.jalur; nav.tandaJalur = tanda;
        nav.alternatif = !!ulang.alternatif;
        nav.titikBerhenti = ulang.titikBerhenti || null;
        nav.penyebab = ulang.penyebab || null;
        nav.status = 'RECOVERING'; statusFrame = 'RECOVERING';
        nav.pelacak.reset();
      }
    }
    nav.perluPeriksa = false;

    // titik kejar: jalur aktif (pure pursuit) atau tujuan langsung
    let kejar = tujuanEfektif;
    if (nav.jalur && nav.jalur.length > 1) {
      const titik = titikKejarJalur(nav.jalur, state, 0.42);
      if (titik) kejar = titik;
    }
    const dx = kejar.x - state.x, dz = kejar.z - state.z;
    const jarakKejar = Math.hypot(dx, dz);
    const arah = jarakKejar > 1e-9
      ? { x: dx / jarakKejar, z: dz / jarakKejar } : { x: 0, z: 0 };
    // navigasi lokal: hindari karakter bergerak lain
    const hindar = opsi.karakterLain && opsi.karakterLain.length
      ? hindariKarakter(state, opsi.karakterLain, { arah }) : null;
    const akselerasi = opsi.akselerasi || 6;
    let v = state.kecepatanAktual || 0;
    let vMau = Math.min(vMaks, Math.max(0.25, jarakEfektif * 2.2));
    if (hindar) vMau *= hindar.faktorKecepatan;
    v += jepit(vMau - v, -akselerasi * dt, akselerasi * dt);
    const langkah = Math.min(Math.max(jarakKejar, jarakEfektif * 0.999), v * dt);
    let gerakX = arah.x * langkah, gerakZ = arah.z * langkah;
    if (hindar) { gerakX += hindar.x * v * dt; gerakZ += hindar.z * v * dt; }
    const dari = { x: state.x, y: state.y || 0, z: state.z };
    const ke = { x: state.x + gerakX, y: dari.y, z: state.z + gerakZ };
    const hasil = sweptAABB(dari, ke, { x: radius, z: radius }, penghalang);
    const gerakNyata = Math.hypot(hasil.pos.x - dari.x, hasil.pos.z - dari.z);
    const gerakDiminta = Math.hypot(gerakX, gerakZ);
    const vAktual = gerakNyata / dt;
    const tertahan = gerakDiminta > 0.005 && gerakNyata < gerakDiminta * 0.35;
    let hadap = state.hadap || 0;
    if (jarakKejar > 0.03 && !opsi.hadapTetap) {
      const mau = Math.atan2(dx, dz);
      let beda = mau - hadap;
      while (beda > Math.PI) beda -= Math.PI * 2;
      while (beda < -Math.PI) beda += Math.PI * 2;
      hadap += jepit(beda, -3.4 * dt, 3.4 * dt);
    }

    // kemajuan nyata membatalkan hitungan percobaan lama
    if (nav.posPulih &&
        Math.hypot(hasil.pos.x - nav.posPulih.x,
          hasil.pos.z - nav.posPulih.z) > 0.6) {
      nav.percobaan = 0; nav.posPulih = null;
      if (nav.status === 'RECOVERING') nav.status = 'bergerak';
    }

    // deteksi macet -> pemulihan berurutan
    let macet = false;
    if (pemulihan) {
      const cek = nav.pelacak.update({ pos: hasil.pos, tujuan: tujuanEfektif,
        perintahJalan: vMau > 0.05, tabrak: hasil.tabrak,
        kontak: hasil.kontak, tertahan, dt });
      if (cek.macet) {
        macet = true;
        if (nav.percobaan >= maksPercobaan) {
          nav.status = 'unreachable';
          nav.penyebab = 'pemulihan gagal setelah ' + maksPercobaan +
            ' percobaan: ' + (cek.penyebab || 'tersangkut');
          statusFrame = 'unreachable';
        } else {
          const ulang = rencanakanUlang(hasil.pos, tujuan, penghalang,
            { radius, terimaAlternatif: opsi.terimaAlternatif });
          nav.percobaan++; nav.replanTerakhir = nav.waktu;
          if (!nav.posPulih) nav.posPulih = { x: hasil.pos.x, z: hasil.pos.z };
          if (ulang.status === 'unreachable') {
            nav.status = 'unreachable'; nav.penyebab = ulang.penyebab;
            statusFrame = 'unreachable';
          } else {
            nav.jalur = ulang.jalur; nav.tandaJalur = tanda;
            nav.alternatif = !!ulang.alternatif;
            nav.titikBerhenti = ulang.titikBerhenti || null;
            nav.penyebab = ulang.penyebab || cek.penyebab;
            nav.status = 'RECOVERING'; statusFrame = 'RECOVERING';
          }
        }
        nav.pelacak.reset();
      }
    }
    const sampai = Math.hypot(tujuanEfektif.x - hasil.pos.x,
      tujuanEfektif.z - hasil.pos.z) <= Math.max(0.05, langkah) &&
      !nav.alternatif;
    if (sampai) { nav.status = 'sampai'; statusFrame = 'sampai'; }
    else if (statusFrame === 'bergerak' && macet) statusFrame = 'STUCK';
    return buatHasil(hasil.pos, tertahan ? vAktual : v, vAktual, {
      hadap, tertahan, tabrak: hasil.tabrak, kontak: hasil.kontak,
      meluncur: hasil.meluncur, sampai, macet, statusGerak: statusFrame });
  }

  // ---------- schema scene script ----------
  const INTERAKSI_SAH = ['duduk', 'meja', 'sandar', 'pintu', 'ambil', 'pegang',
    'lepas', 'tangga', 'dorong'];
  // Validasi + warning. Naskah lama tanpa versiApi dianggap versi 1 dan
  // tetap sah (backward compatible); field tak dikenal = warning, bukan
  // error, supaya naskah dari masa depan tidak langsung rusak.
  function validasiSchema(naskah) {
    const error = [], warning = [];
    if (!naskah || typeof naskah !== 'object')
      return { sah: false, error: ['naskah bukan objek JSON'], warning };
    const versi = naskah.versiApi == null ? 1 : naskah.versiApi;
    if (versi > VERSI_API)
      warning.push(`versiApi ${versi} lebih baru dari yang didukung (${VERSI_API}); perintah baru mungkin diabaikan`);
    const FIELD_NASKAH = ['judul', 'rasio', 'resolusi', 'fps', 'panggung', 'waktu',
      'cuaca', 'gayaKarakter', 'musik', 'figuran', 'pemeran', 'adegan', 'mood',
      'versiApi', 'fisik', 'audio', 'objek', 'mood'];
    for (const f of Object.keys(naskah))
      if (!FIELD_NASKAH.includes(f)) warning.push(`field naskah tidak dikenal: ${f}`);
    const f = naskah.fisik || {};
    for (const p of f.permukaan || [])
      if (!['platform', 'tangga', 'rampa'].includes(p.jenis))
        error.push(`fisik.permukaan jenis tidak sah: ${p.jenis}`);
    for (const k of f.penghalang || [])
      if (typeof k.x !== 'number' || typeof k.z !== 'number')
        error.push('fisik.penghalang butuh x,z angka');
    (naskah.adegan || []).forEach((a, i) => {
      for (const aksi of a.aksi || []) {
        if (aksi.interaksi) {
          if (!INTERAKSI_SAH.includes(aksi.interaksi.jenis))
            error.push(`adegan ${i + 1}: interaksi.jenis tidak sah: ${aksi.interaksi.jenis}`);
          if (aksi.interaksi.titik && !Array.isArray(aksi.interaksi.titik))
            error.push(`adegan ${i + 1}: interaksi.titik harus [x,z]`);
        }
      }
    });
    return { sah: error.length === 0, error, warning, versi };
  }

  const Fisik = {
    VERSI_API, DIM, RASIO_STANCE, BATAS_SENDI, TRANSISI_SAH, INTERAKSI_SAH,
    PENGHALANG_PANGGUNG,
    panjangLangkah, frekuensiLangkah, targetKaki, ikDuaSendi,
    permukaanDariNaskah, tinggiTanah, penghalangDariNaskah,
    sweptAABB, pisahAntarkarakter, hindariKarakter, batasiSendi, pusatGravitasi,
    RADIUS_KAPSUL, buatColliderKarakter, colliderDariObjek,
    daftarColliderLingkungan, titikDiDalamPenghalang, segmenBebas,
    cariJalur, posisiDiJalur, gerakLangkah, PelacakMacet, periksaJalur,
    rencanakanUlang, titikKejarJalur,
    MesinKeadaan, koreksiInteraksi, validasiTimeline, validasiSchema,
    jepit, lerp, halus,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Fisik;
  global.Fisik = Fisik;
})(typeof window !== 'undefined' ? window : globalThis);
