/*
 * Kamera — AI cinematography & smart camera (v1.7).
 * Murni matematika (tanpa THREE) supaya bisa diuji di Node.
 * Prinsip: kamera bercerita, tidak menembus objek solid, wajah terlihat
 * bila dibutuhkan, komposisi dievaluasi dan dikoreksi dengan mencari
 * sudut alternatif — bukan asal mendekati target.
 */
(function (global) {
  'use strict';
  const jepit = (v, a, b) => Math.max(a, Math.min(b, v));
  const F = () => (typeof module !== 'undefined' && module.exports)
    ? require('./fisik.js') : global.Fisik;

  // --- pemilihan shot berdasarkan konteks cerita ---
  // konteks: {jumlahBicara, mendengarkan, emosional, sendirian, bergerak,
  //           lokasiBaru, dudukBersebelahan, presetManual}
  function pilihShotKonteks(k) {
    k = k || {};
    if (k.presetManual && k.presetManual !== 'auto')
      return { preset: k.presetManual, gerakan: k.gerakanManual || 'diam',
        alasan: 'override manual sutradara' };
    if (k.lokasiBaru)
      return { preset: 'establishing', gerakan: 'diam', alasan: 'memperkenalkan lokasi' };
    if (k.emosional)
      return { preset: 'close-up', gerakan: 'push-in', alasan: 'kalimat emosional: wajah harus terbaca' };
    if (k.bergerak)
      return { preset: 'medium', gerakan: 'follow', alasan: 'karakter berjalan: tracking' };
    if (k.jumlahBicara >= 2 && k.mendengarkan)
      return { preset: 'over-shoulder', gerakan: 'diam', alasan: 'mendengarkan lawan bicara' };
    if (k.jumlahBicara >= 2 || k.dudukBersebelahan)
      return { preset: 'two-shot', gerakan: 'diam', alasan: 'dua karakter berdialog' };
    if (k.sendirian)
      return { preset: 'wide', gerakan: 'pull-out', alasan: 'sendirian: ruang luas menekankan sepi' };
    return { preset: 'medium', gerakan: 'diam', alasan: 'shot percakapan standar' };
  }

  function sudutWajah(posKamera, subjek) {
    // 0 = kamera tepat di depan wajah, 180 = tepat di punggung
    const dx = posKamera.x - subjek.x, dz = posKamera.z - subjek.z;
    const d = Math.hypot(dx, dz) || 1;
    const fx = Math.sin(subjek.hadap || 0), fz = Math.cos(subjek.hadap || 0);
    const cos = jepit((dx / d) * fx + (dz / d) * fz, -1, 1);
    return Math.acos(cos) * 180 / Math.PI;
  }
  function kameraDiDalam(pos, penghalang) {
    const fisik = F();
    return fisik ? fisik.titikDiDalamPenghalang(pos.x, pos.z, penghalang, 0.18, pos.y) : null;
  }
  function pandanganTerhalang(posKamera, subjek, penghalang) {
    const fisik = F(); if (!fisik) return null;
    // ray kamera -> kepala subjek; abaikan 0.45 terakhir (ruang subjek)
    const kepala = { x: subjek.x, z: subjek.z };
    const d = Math.hypot(kepala.x - posKamera.x, kepala.z - posKamera.z);
    const tAkhir = d > 0.5 ? (d - 0.45) / d : 0;
    const ujung = { x: posKamera.x + (kepala.x - posKamera.x) * tAkhir,
      z: posKamera.z + (kepala.z - posKamera.z) * tAkhir };
    return fisik.segmenBebas(posKamera, ujung, penghalang, 0.12) ? null : 'terhalang';
  }

  // Evaluasi komposisi satu kandidat kamera. Skor 0..100.
  function nilaiKomposisi(posKamera, target, subjek, penghalang, opsi) {
    opsi = opsi || {};
    const masalah = [];
    let skor = 100;
    const diDalam = kameraDiDalam(posKamera, penghalang);
    if (diDalam) { skor -= 70; masalah.push('kamera di dalam ' + (diDalam.nama || 'objek')); }
    if (pandanganTerhalang(posKamera, subjek, penghalang)) {
      skor -= 55; masalah.push('pandangan ke karakter terhalang objek');
    }
    const sudut = sudutWajah(posKamera, subjek);
    if (opsi.butuhWajah) {
      if (sudut > 115) { skor -= 45; masalah.push('punggung ke kamera padahal wajah dibutuhkan'); }
      else if (sudut > 85) { skor -= 18; masalah.push('wajah terlalu menyamping'); }
      else if (sudut > 60) skor -= 6;
    }
    // ukuran subjek dalam frame dari jarak & fov (approx vertikal)
    const jarak = Math.hypot(posKamera.x - subjek.x, posKamera.z - subjek.z);
    const fov = (opsi.fov || 52) * Math.PI / 180;
    const tinggiFrame = 2 * jarak * Math.tan(fov / 2);
    const rasioSubjek = 2.6 / Math.max(0.5, tinggiFrame);
    const rasioIdeal = opsi.rasioIdeal || 0.55;
    const selisihRasio = Math.abs(rasioSubjek - rasioIdeal);
    if (selisihRasio > 0.35) { skor -= 16; masalah.push('ukuran subjek tidak sesuai shot'); }
    else skor -= selisihRasio * 22;
    // headroom: target aim terlalu tinggi/rendah memotong kepala/kaki
    const tinggiKepala = (subjek.y || 0) + 2.45;
    if (target && target.y > tinggiKepala + 0.25) {
      skor -= 12; masalah.push('kepala terancam terpotong (aim terlalu tinggi)');
    }
    if (posKamera.y < 0.35) { skor -= 20; masalah.push('kamera terlalu rendah/menembus lantai'); }
    // ruang subtitle: subjek jangan memenuhi bawah frame pada shot dekat
    if (opsi.rasioIdeal >= 0.8 && rasioSubjek > 1.05) {
      skor -= 10; masalah.push('tidak ada ruang untuk subtitle');
    }
    return { skor: Math.max(0, skor), masalah, sudutWajah: sudut, jarak, rasioSubjek };
  }

  /*
   * Koreksi kamera: coba kandidat sudut/jarak/tinggi di sekitar posisi
   * awal, pilih skor komposisi terbaik dengan penalti penyimpangan
   * kecil (komposisi asli dipertahankan bila sudah bagus).
   * opsi: {butuhWajah, fov, rasioIdeal, sumbu:{x,z}, sisi:1|-1}
   * sumbu+sisi mengunci aturan 180 derajat percakapan.
   */
  function koreksiKamera(posAwal, target, subjek, penghalang, opsi) {
    opsi = opsi || {};
    penghalang = (penghalang || []).filter(k => k.solid !== false);
    const nilaiAwal = nilaiKomposisi(posAwal, target, subjek, penghalang, opsi);
    const dx = posAwal.x - target.x, dz = posAwal.z - target.z;
    const jarakAwal = Math.max(1.2, Math.hypot(dx, dz));
    const azimutAwal = Math.atan2(dx, dz);
    const kandidat = [{ pos: { ...posAwal }, deviasi: 0 }];
    const geserSudut = [12, -12, 25, -25, 40, -40, 60, -60, 85, -85, 115, -115];
    for (const derajat of geserSudut)
      for (const skala of [1, 0.85, 1.18])
        for (const dy of [0, 0.7]) {
          const az = azimutAwal + derajat * Math.PI / 180;
          const j = jarakAwal * skala;
          kandidat.push({ deviasi: Math.abs(derajat) / 115 + Math.abs(skala - 1),
            pos: { x: target.x + Math.sin(az) * j, z: target.z + Math.cos(az) * j,
              y: Math.max(0.5, posAwal.y + dy) } });
        }
    // kandidat depan wajah (3/4) bila wajah dibutuhkan
    if (opsi.butuhWajah)
      for (const derajat of [0, 30, -30, 50, -50])
        for (const skala of [0.9, 1.05]) {
          const az = (subjek.hadap || 0) + derajat * Math.PI / 180;
          const j = jarakAwal * skala;
          kandidat.push({ deviasi: 0.45 + Math.abs(derajat) / 200,
            pos: { x: subjek.x + Math.sin(az) * j, z: subjek.z + Math.cos(az) * j,
              y: Math.max(0.5, posAwal.y) } });
        }
    let terbaik = null;
    for (const k of kandidat) {
      // aturan 180: kamera tetap di sisi sumbu yang sama
      if (opsi.sumbu && opsi.sisi) {
        const rel = { x: k.pos.x - subjek.x, z: k.pos.z - subjek.z };
        const silang = opsi.sumbu.x * rel.z - opsi.sumbu.z * rel.x;
        if (silang * opsi.sisi < -0.05) continue;
      }
      const nilai = nilaiKomposisi(k.pos, target, subjek, penghalang, opsi);
      const skorAkhir = nilai.skor - k.deviasi * 9;
      if (!terbaik || skorAkhir > terbaik.skorAkhir)
        terbaik = { pos: k.pos, nilai, skorAkhir, deviasi: k.deviasi };
    }
    const dikoreksi = terbaik && terbaik.deviasi > 0.01 &&
      terbaik.nilai.skor > nilaiAwal.skor + 4;
    const dipilih = dikoreksi ? terbaik : { pos: { ...posAwal }, nilai: nilaiAwal };
    return { pos: dipilih.pos, skor: dipilih.nilai.skor,
      masalahAwal: nilaiAwal.masalah, masalah: dipilih.nilai.masalah,
      sudutWajah: dipilih.nilai.sudutWajah, dikoreksi: !!dikoreksi,
      alasan: dikoreksi
        ? 'koreksi: ' + (nilaiAwal.masalah.join('; ') || 'komposisi kurang')
        : 'komposisi awal dipertahankan' };
  }

  const Kamera = { pilihShotKonteks, sudutWajah, kameraDiDalam,
    pandanganTerhalang, nilaiKomposisi, koreksiKamera };
  if (typeof module !== 'undefined' && module.exports) module.exports = Kamera;
  global.Kamera = Kamera;
})(typeof window !== 'undefined' ? window : globalThis);
