// Pengujian AI cinematography / smart camera (8 skenario).
// Jalankan: node scripts/uji-kamera.js
'use strict';
const K = require('../ui/modul/kamera.js');
let lulus = 0, gagal = 0;
function cek(nama, syarat, info) {
  if (syarat) { lulus++; console.log('  ok  ', nama, info || ''); }
  else { gagal++; console.log('  GAGAL', nama, info || ''); }
}
console.log('Smart camera');
// 1. bicara di depan tembok: kamera awal di dalam tembok -> pindah
const tembok = [{ x: 0, z: 3, w: 8, d: 0.5, tinggi: 3.4, nama: 'tembok' }];
let subjek = { x: 0, z: 1.5, y: 0, hadap: 0 }; // menghadap +z (ke kamera/tembok)
let h = K.koreksiKamera({ x: 0, y: 2.4, z: 3 }, { x: 0, y: 2, z: 1.5 },
  subjek, tembok, { butuhWajah: true, rasioIdeal: 0.55 });
cek('1 kamera keluar dari tembok', !K.kameraDiDalam(h.pos, tembok) && h.dikoreksi,
  h.alasan);
// 2. dua berhadapan: two-shot + aturan 180 tidak dilanggar koreksi
cek('2 konteks dua bicara = two-shot',
  K.pilihShotKonteks({ jumlahBicara: 2 }).preset === 'two-shot');
const sumbu = { x: 1, z: 0 }; // A->B ke +x, kamera sisi +1
h = K.koreksiKamera({ x: 0, y: 2.4, z: -4 }, { x: 0, y: 2, z: 0 },
  { x: -1, z: 0, y: 0, hadap: Math.PI / 2 }, tembok,
  { butuhWajah: true, sumbu, sisi: 1, rasioIdeal: 0.55 });
const silang = sumbu.x * (h.pos.z - 0) - sumbu.z * (h.pos.x + 1);
cek('2b koreksi menjaga sisi sumbu 180', silang >= -0.05, 'silang ' + silang.toFixed(2));
// 3. berjalan melewati bangunan: kamera follow terhalang -> sudut alternatif
const gedung = [{ x: 2.5, z: 2.5, w: 3, d: 3, tinggi: 4, nama: 'bangunan' }];
subjek = { x: 0, z: 0, y: 0, hadap: Math.PI / 2 };
h = K.koreksiKamera({ x: 3.5, y: 2.6, z: 3.5 }, { x: 0, y: 1.8, z: 0 },
  subjek, gedung, { butuhWajah: false, rasioIdeal: 0.5 });
cek('3 follow tidak tertutup bangunan',
  !K.pandanganTerhalang(h.pos, subjek, gedung) && !K.kameraDiDalam(h.pos, gedung));
// 4. close-up sedih: konteks emosional + wajah depan/3-4
cek('4 konteks emosional = close-up push-in',
  K.pilihShotKonteks({ emosional: true }).preset === 'close-up');
subjek = { x: 0, z: 0, y: 0, hadap: 0 };
h = K.koreksiKamera({ x: 0.5, y: 2.4, z: -3.2 }, { x: 0, y: 2.1, z: 0 },
  subjek, [], { butuhWajah: true, rasioIdeal: 0.9 });
cek('4b close-up tidak punggung', h.sudutWajah < 85,
  'sudut wajah ' + h.sudutWajah.toFixed(0) + '°');
// 5. dialog OTS: mendengarkan = over-shoulder
cek('5 mendengarkan = over-shoulder',
  K.pilihShotKonteks({ jumlahBicara: 2, mendengarkan: true }).preset === 'over-shoulder');
// 6. duduk bersebelahan = two-shot
cek('6 duduk bersebelahan = two-shot',
  K.pilihShotKonteks({ dudukBersebelahan: true }).preset === 'two-shot');
// 7. membelakangi kamera padahal wajah dibutuhkan -> koreksi ke depan
subjek = { x: 0, z: 0, y: 0, hadap: Math.PI }; // wajah ke -z, kamera di +z
h = K.koreksiKamera({ x: 0, y: 2.4, z: 4 }, { x: 0, y: 2, z: 0 },
  subjek, [], { butuhWajah: true, rasioIdeal: 0.55 });
cek('7 punggung dikoreksi ke wajah', h.dikoreksi && h.sudutWajah < 85,
  'sudut ' + h.sudutWajah.toFixed(0) + '°');
// 8. tertutup objek: cari sudut alternatif, subjek tidak hilang
const pohon = [{ x: 0, z: 2, w: 1.2, d: 1.2, tinggi: 4, nama: 'pohon' }];
subjek = { x: 0, z: 0, y: 0, hadap: 0 };
h = K.koreksiKamera({ x: 0, y: 2.4, z: 4.5 }, { x: 0, y: 2, z: 0 },
  subjek, pohon, { butuhWajah: true, rasioIdeal: 0.55 });
cek('8 sudut alternatif saat tertutup',
  !K.pandanganTerhalang(h.pos, subjek, pohon) && h.skor > 60,
  'skor ' + h.skor.toFixed(0));
// komposisi bagus tidak diutak-atik; manual override dihormati
h = K.koreksiKamera({ x: 1.5, y: 2.4, z: 4.5 }, { x: 0, y: 2, z: 0 },
  subjek, [], { butuhWajah: true, rasioIdeal: 0.55 });
cek('komposisi bagus dipertahankan', !h.dikoreksi);
cek('manual override', K.pilihShotKonteks({ presetManual: 'low-angle' }).preset === 'low-angle');
cek('sendirian = wide, berjalan = follow, lokasi = establishing',
  K.pilihShotKonteks({ sendirian: true }).preset === 'wide' &&
  K.pilihShotKonteks({ bergerak: true }).gerakan === 'follow' &&
  K.pilihShotKonteks({ lokasiBaru: true }).preset === 'establishing');
console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
