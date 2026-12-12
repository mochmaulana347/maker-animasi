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
  };
  function penghalangDariNaskah(naskah, panggung) {
    const f = (naskah && naskah.fisik) || {};
    const daftar = [];
    if (f.penghalangBawaan !== false && PENGHALANG_PANGGUNG[panggung])
      daftar.push(...PENGHALANG_PANGGUNG[panggung]);
    if (Array.isArray(f.penghalang)) daftar.push(...f.penghalang);
    return daftar;
  }

  // ---------- collision swept AABB ----------
  // Karakter = AABB setengah lebar hx, setengah dalam hz, tinggi badan.
  // Gerak dari->ke diuji kontinu (slab method per sumbu + substep) dan
  // digeser menyusuri permukaan (slide), bukan berhenti total.
  function sweptAABB(dari, ke, setengah, penghalang) {
    let pos = { x: dari.x, y: dari.y || 0, z: dari.z };
    const tabrak = [];
    const total = { x: ke.x - dari.x, z: ke.z - dari.z };
    const jarak = Math.hypot(total.x, total.z);
    const langkah = Math.max(1, Math.ceil(jarak / 0.08));   // substep CCD
    for (let s = 0; s < langkah; s++) {
      let sisa = { x: total.x / langkah, z: total.z / langkah };
      for (let iter = 0; iter < 3; iter++) {
        // dorong keluar dulu bila mulai dari dalam kotak (termasuk diam)
        let didorong = false;
        for (const k of penghalang || []) {
          const tinggiKotak = k.tinggi == null ? 3 : k.tinggi;
          if (pos.y >= tinggiKotak) continue;
          const minX = (k.x || 0) - (k.w || 1) / 2 - setengah.x;
          const maxX = (k.x || 0) + (k.w || 1) / 2 + setengah.x;
          const minZ = (k.z || 0) - (k.d || 1) / 2 - setengah.z;
          const maxZ = (k.z || 0) + (k.d || 1) / 2 + setengah.z;
          if (pos.x > minX && pos.x < maxX && pos.z > minZ && pos.z < maxZ) {
            const keluar = [
              { d: pos.x - minX, x: minX, z: pos.z }, { d: maxX - pos.x, x: maxX, z: pos.z },
              { d: pos.z - minZ, x: pos.x, z: minZ }, { d: maxZ - pos.z, x: pos.x, z: maxZ },
            ].sort((a, b) => a.d - b.d)[0];
            pos = { x: keluar.x, y: pos.y, z: keluar.z };
            const nama = k.nama || 'penghalang';
            if (!tabrak.includes(nama)) tabrak.push(nama);
            didorong = true;
          }
        }
        if (Math.abs(sisa.x) < 1e-9 && Math.abs(sisa.z) < 1e-9) break;
        let tMin = 1, sumbuMin = null, kotakMin = null;
        for (const k of penghalang || []) {
          const tinggiKotak = k.tinggi == null ? 3 : k.tinggi;
          if (pos.y >= tinggiKotak) continue;              // di atas kotak
          const minX = (k.x || 0) - (k.w || 1) / 2 - setengah.x;
          const maxX = (k.x || 0) + (k.w || 1) / 2 + setengah.x;
          const minZ = (k.z || 0) - (k.d || 1) / 2 - setengah.z;
          const maxZ = (k.z || 0) + (k.d || 1) / 2 + setengah.z;
          // sudah di dalam: dorong keluar lewat sisi terdekat
          if (pos.x > minX && pos.x < maxX && pos.z > minZ && pos.z < maxZ) {
            const keluar = [
              { d: pos.x - minX, x: minX, z: pos.z }, { d: maxX - pos.x, x: maxX, z: pos.z },
              { d: pos.z - minZ, x: pos.x, z: minZ }, { d: maxZ - pos.z, x: pos.x, z: maxZ },
            ].sort((a, b) => a.d - b.d)[0];
            pos = { x: keluar.x, y: pos.y, z: keluar.z };
            if (!tabrak.includes(k.nama || 'penghalang')) tabrak.push(k.nama || 'penghalang');
            continue;
          }
          let tAwal = 0, tAkhir = 1, sumbu = null, ok = true;
          for (const [p, v, mn, mx, namaSumbu] of [
            [pos.x, sisa.x, minX, maxX, 'x'], [pos.z, sisa.z, minZ, maxZ, 'z']]) {
            if (Math.abs(v) < 1e-12) { if (p <= mn || p >= mx) { ok = false; break; } }
            else {
              let t1 = (mn - p) / v, t2 = (mx - p) / v;
              if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
              if (t1 > tAwal) { tAwal = t1; sumbu = namaSumbu; }
              tAkhir = Math.min(tAkhir, t2);
              if (tAwal > tAkhir) { ok = false; break; }
            }
          }
          if (ok && tAwal >= 0 && tAwal < tMin) { tMin = tAwal; sumbuMin = sumbu; kotakMin = k; }
        }
        if (!kotakMin) { pos.x += sisa.x; pos.z += sisa.z; sisa = { x: 0, z: 0 }; }
        else {
          const t = Math.max(0, tMin - 1e-4);
          pos.x += sisa.x * t; pos.z += sisa.z * t;
          sisa = { x: sisa.x * (1 - t), z: sisa.z * (1 - t) };
          if (sumbuMin === 'x') sisa.x = 0; else if (sumbuMin === 'z') sisa.z = 0;
          const nama = kotakMin.nama || 'penghalang';
          if (!tabrak.includes(nama)) tabrak.push(nama);
        }
      }
    }
    return { pos, tabrak };
  }
  // Pisahkan karakter yang bertumpuk (jarak minimum antar pusat badan).
  function pisahAntarkarakter(daftar, jarakMin) {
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
    }
    return hasil;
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
    const radius = opsi.radius == null ? RADIUS_KAPSUL : opsi.radius;
    const sel = opsi.sel || 0.25;
    const batas = opsi.batas || 9.5;
    const solid = (penghalang || []).filter(k => k.solid !== false);
    const tujuanDiDalam = titikDiDalamPenghalang(ke.x, ke.z, solid, radius);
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
      penghalangTujuan: tujuanDiDalam ? (tujuanDiDalam.nama || 'penghalang') : null };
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

  // ---------- collision-aware movement (kecepatan + delta time) ----------
  // state: {x,z,y,hadap,kecepatanAktual}; target {x,z} atau jalur polyline.
  // Mengembalikan state baru; animasi jalan mengikuti kecepatan aktual,
  // tertahan penghalang = kecepatan aktual turun, bukan jalan di tempat.
  function gerakLangkah(state, target, dt, opsi) {
    opsi = opsi || {};
    dt = jepit(dt || 1 / 30, 0.001, 0.1);
    const penghalang = opsi.penghalang || [];
    const radius = opsi.radius == null ? RADIUS_KAPSUL : opsi.radius;
    const vMaks = opsi.kecepatan || 1.55;
    let tujuan = target;
    if (Array.isArray(target)) {           // polyline: kejar titik berikutnya
      tujuan = target.find(p => Math.hypot(p.x - state.x, p.z - state.z) > 0.12)
        || target[target.length - 1];
    }
    const dx = tujuan.x - state.x, dz = tujuan.z - state.z;
    const jarak = Math.hypot(dx, dz);
    const akselerasi = opsi.akselerasi || 6;
    let v = state.kecepatanAktual || 0;
    const vMau = jarak < 0.03 ? 0 : Math.min(vMaks, Math.max(0.25, jarak * 2.2));
    v += jepit(vMau - v, -akselerasi * dt, akselerasi * dt);
    const langkah = Math.min(jarak, v * dt);
    const dari = { x: state.x, y: state.y || 0, z: state.z };
    const ke = jarak < 1e-9 ? dari
      : { x: state.x + dx / jarak * langkah, y: dari.y, z: state.z + dz / jarak * langkah };
    // CCD: swept capsule (lingkaran radius) vs AABB, substep anti-tunneling
    const hasil = sweptAABB(dari, ke, { x: radius, z: radius }, penghalang);
    const gerakNyata = Math.hypot(hasil.pos.x - dari.x, hasil.pos.z - dari.z);
    const vAktual = gerakNyata / dt;
    const tertahan = langkah > 0.005 && gerakNyata < langkah * 0.35;
    // arah hadap terpisah dari arah gerak: berputar terbatas ke arah jalan
    let hadap = state.hadap || 0;
    if (jarak > 0.03 && !opsi.hadapTetap) {
      const mau = Math.atan2(dx, dz);
      let beda = mau - hadap;
      while (beda > Math.PI) beda -= Math.PI * 2;
      while (beda < -Math.PI) beda += Math.PI * 2;
      hadap += jepit(beda, -3.4 * dt, 3.4 * dt);
    }
    // ground detection + snapping halus (tangga/rampa/platform)
    const tanah = tinggiTanah(hasil.pos.x, hasil.pos.z, opsi.permukaan || []);
    const ySbl = state.y || 0;
    const y = Math.abs(tanah - ySbl) < 0.02 ? tanah
      : ySbl + jepit(tanah - ySbl, -3.2 * dt, 3.2 * dt);
    return { x: hasil.pos.x, z: hasil.pos.z, y, hadap,
      kecepatanAktual: tertahan ? vAktual : v,
      kecepatanAnimasi: vAktual,          // kaki mengikuti gerak nyata
      tertahan, tabrak: hasil.tabrak,
      sampai: jarak <= Math.max(0.04, langkah),
      collider: buatColliderKarakter({ x: hasil.pos.x, y, z: hasil.pos.z },
        { radius, id: state.id }) };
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
    sweptAABB, pisahAntarkarakter, batasiSendi, pusatGravitasi,
    RADIUS_KAPSUL, buatColliderKarakter, colliderDariObjek,
    daftarColliderLingkungan, titikDiDalamPenghalang, segmenBebas,
    cariJalur, posisiDiJalur, gerakLangkah,
    MesinKeadaan, koreksiInteraksi, validasiTimeline, validasiSchema,
    jepit, lerp, halus,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Fisik;
  global.Fisik = Fisik;
})(typeof window !== 'undefined' ? window : globalThis);
