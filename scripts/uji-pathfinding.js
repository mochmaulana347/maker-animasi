// Pengujian wajib physics/collision/pathfinding (8 skenario) + audit gesture.
// Jalankan: node scripts/uji-pathfinding.js
'use strict';
const F = require('../ui/modul/fisik.js');
let lulus = 0, gagal = 0;
function cek(nama, syarat, info) {
  if (syarat) { lulus++; console.log('  ok  ', nama, info || ''); }
  else { gagal++; console.log('  GAGAL', nama, info || ''); }
}
function tembusJalur(jalur, penghalang) {
  for (let i = 1; i < jalur.length; i++)
    if (!F.segmenBebas(jalur[i - 1], jalur[i], penghalang, F.RADIUS_KAPSUL - 0.02))
      return true;
  return false;
}
console.log('Pathfinding & collision');
// 1. jalan lurus tanpa penghalang
let h = F.cariJalur({ x: -3, z: 0 }, { x: 3, z: 0 }, []);
cek('1 lurus tanpa penghalang', h.status === 'ok' && h.jalur.length === 2 && Math.abs(h.panjang - 6) < 0.01);
// 2+3. tujuan di balik tembok -> memutar, tidak menembus
const tembok = [{ x: 0, z: 0, w: 6, d: 0.4, tinggi: 3, nama: 'tembok' }];
h = F.cariJalur({ x: 0, z: 2.5 }, { x: 0, z: -2.5 }, tembok);
cek('2 tujuan di balik tembok tercapai', h.status === 'ok');
cek('3 jalur memutar & tidak menembus', h.jalur.length > 2 && !tembusJalur(h.jalur, tembok),
  'panjang ' + h.panjang.toFixed(2));
// 4. lewat pintu (celah 1.2 di tembok)
const pintu = [
  { x: -2.1, z: 0, w: 3, d: 0.4, tinggi: 3, nama: 'dinding kiri' },
  { x: 2.1, z: 0, w: 3, d: 0.4, tinggi: 3, nama: 'dinding kanan' }];
h = F.cariJalur({ x: 0, z: 2.5 }, { x: 0, z: -2.5 }, pintu);
cek('4 lewat pintu', h.status === 'ok' && !tembusJalur(h.jalur, pintu) &&
  F.segmenBebas({ x: 0, z: 2.5 }, { x: 0, z: -2.5 }, pintu, F.RADIUS_KAPSUL));
// 5. celah terlalu sempit (0.4 < diameter kapsul 0.68) -> tidak dipaksa
const sempit = [
  { x: -1.7, z: 0, w: 3, d: 0.4, tinggi: 3, nama: 'dinding kiri' },
  { x: 1.7, z: 0, w: 3, d: 0.4, tinggi: 3, nama: 'dinding kanan' },
  { x: -4.5, z: 0, w: 3, d: 0.4, tinggi: 3, nama: 'penutup kiri' },
  { x: 4.5, z: 0, w: 3, d: 0.4, tinggi: 3, nama: 'penutup kanan' }];
h = F.cariJalur({ x: 0, z: 2.5 }, { x: 0, z: -2.5 }, sempit);
cek('5 celah sempit tidak ditembus', !tembusJalur(h.jalur, sempit) &&
  (h.status === 'unreachable' || h.panjang > 9), h.status + ' ' + h.panjang.toFixed(2));
// 6. dua karakter berpapasan: pisah + gerak langkah tidak tumpuk
let a = { id: 'a', x: -2, z: 0, y: 0, hadap: Math.PI / 2, kecepatanAktual: 0 };
let b = { id: 'b', x: 2, z: 0.25, y: 0, hadap: -Math.PI / 2, kecepatanAktual: 0 };
let jarakMin = Infinity;
for (let i = 0; i < 240; i++) {
  a = F.gerakLangkah(a, { x: 2, z: 0 }, 1 / 30, { kecepatan: 1.55 });
  b = F.gerakLangkah(b, { x: -2, z: 0.25 }, 1 / 30, { kecepatan: 1.55 });
  const pisah = F.pisahAntarkarakter([
    { id: 'a', x: a.x, z: a.z, y: 0 }, { id: 'b', x: b.x, z: b.z, y: 0 }]);
  a.x = pisah[0].x; a.z = pisah[0].z; b.x = pisah[1].x; b.z = pisah[1].z;
  jarakMin = Math.min(jarakMin, Math.hypot(a.x - b.x, a.z - b.z));
}
cek('6 berpapasan tidak tumpuk & sampai', jarakMin >= 0.6 && a.x > 1.8 && b.x < -1.8,
  'jarakMin ' + jarakMin.toFixed(2));
// 7. mendekati meja: berhenti sebelum menembus
const meja = [{ x: 0, z: -1, w: 2.4, d: 1, tinggi: 1.1, nama: 'meja' }];
h = F.cariJalur({ x: 0, z: 2.5 }, { x: 0, z: -1 }, meja);
const ujung = h.jalur[h.jalur.length - 1];
cek('7 berhenti sebelum meja', h.status === 'unreachable' &&
  !F.titikDiDalamPenghalang(ujung.x, ujung.z, meja, F.RADIUS_KAPSUL - 0.02) &&
  ujung.z > -0.5, 'ujung z=' + ujung.z.toFixed(2));
// gerak cepat ke meja: CCD tidak tunneling, animasi berhenti saat tertahan
let st = { x: 0, z: 2, y: 0, hadap: Math.PI, kecepatanAktual: 3.4 };
for (let i = 0; i < 120; i++)
  st = F.gerakLangkah(st, { x: 0, z: -1 }, 1 / 30,
    { penghalang: meja, kecepatan: 3.4 });
cek('7b CCD anti-tunneling + tidak jalan di tempat',
  st.z >= -0.5 + F.RADIUS_KAPSUL - 0.05 && st.kecepatanAnimasi < 0.2,
  'z=' + st.z.toFixed(2) + ' vAnim=' + st.kecepatanAnimasi.toFixed(2));
// 8. tujuan unreachable (terkurung tembok penuh)
const kurung = [
  { x: 0, z: -2, w: 5, d: 0.4, tinggi: 3, nama: 'utara' },
  { x: 0, z: 2, w: 5, d: 0.4, tinggi: 3, nama: 'selatan' },
  { x: -2.5, z: 0, w: 0.4, d: 4.4, tinggi: 3, nama: 'barat' },
  { x: 2.5, z: 0, w: 0.4, d: 4.4, tinggi: 3, nama: 'timur' }];
h = F.cariJalur({ x: 5, z: 0 }, { x: 0, z: 0 }, kurung);
cek('8 unreachable dilaporkan, jalur tidak menembus',
  h.status === 'unreachable' && !tembusJalur(h.jalur, kurung));
// capsule + registrasi + dekorasi non-solid + ground
const kapsul = F.buatColliderKarakter({ x: 1, y: 0, z: 2 }, { id: 'x' });
cek('capsule collider', kapsul.jenis === 'capsule' && kapsul.radius === F.RADIUS_KAPSUL);
const daftar = F.daftarColliderLingkungan(
  { fisik: { collider: [{ x: 0, z: 0, w: 1, d: 1, nama: 'manual' },
    { x: 3, z: 3, w: 1, d: 1, nama: 'dekorasi', solid: false },
    { min: { x: -1, y: 0, z: -1 }, max: { x: 1, y: 2, z: 1 }, nama: 'bbox' }] } },
  'pos-ronda');
cek('registrasi collider (bawaan+manual+bbox, dekorasi dibuang)',
  daftar.some(k => k.nama === 'manual') && daftar.some(k => k.nama === 'bbox') &&
  !daftar.some(k => k.nama === 'dekorasi') && daftar.length >= 5);
let naik = { x: 0, z: -2, y: 0, hadap: 0, kecepatanAktual: 1.5 };
const tangga = [{ jenis: 'tangga', x: 0, z: 0, w: 2, d: 3, tinggi: 0.9, anak: 3, arah: 'z+' }];
let yMaks = 0;
for (let i = 0; i < 150; i++) {
  naik = F.gerakLangkah(naik, { x: 0, z: 1.2 }, 1 / 30, { permukaan: tangga });
  yMaks = Math.max(yMaks, naik.y);
}
cek('ground tangga: naik & menapak', yMaks > 0.7 && naik.y > 0.7 && naik.y <= 0.95,
  'yMaks=' + yMaks.toFixed(2) + ' y=' + naik.y.toFixed(2));
// audit gesture tangan terangkat lebay
const fs = require('fs');
const gesture = fs.readFileSync(__dirname + '/../ui/modul/gesture.js', 'utf8');
const angkat = [...gesture.matchAll(/bahu(?:Kiri|Kanan)X -= \(?([0-9.]+)/g)]
  .map(m => parseFloat(m[1]));
cek('gesture: tidak ada bahu terangkat > 1.95 rad',
  Math.max(...angkat) <= 1.95, 'maks ' + Math.max(...angkat));
console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
