// Uji v2.0 BAGIAN B: collision recovery + gerak natural.
// Jalankan: node scripts/uji-motion.js
'use strict';
const F = require('../ui/modul/fisik.js');
const G = require('../ui/modul/gesture.js');
let lulus = 0, gagal = 0;
function cek(nama, syarat, info) {
  if (syarat) { lulus++; console.log('  ok  ', nama, info || ''); }
  else { gagal++; console.log('  GAGAL', nama, info || ''); }
}
const DT = 1 / 30;
function jalanSampai(state, target, opsi, maksDetik, ubahOpsi) {
  const riwayat = { status: new Set(), maksLangkah: 0, meluncur: false,
    kontak: [], vMaksSetelahPulih: 0 };
  let pulih = false;
  for (let i = 0; i < maksDetik / DT; i++) {
    const o = ubahOpsi ? ubahOpsi(i * DT, opsi) : opsi;
    const sbl = { x: state.x, z: state.z };
    state = F.gerakLangkah(state, target, DT, o);
    riwayat.maksLangkah = Math.max(riwayat.maksLangkah,
      Math.hypot(state.x - sbl.x, state.z - sbl.z));
    riwayat.status.add(state.statusGerak);
    if (state.meluncur) riwayat.meluncur = true;
    if (state.kontak.length) riwayat.kontak.push(...state.kontak);
    if (state.statusGerak === 'RECOVERING') pulih = true;
    else if (pulih) riwayat.vMaksSetelahPulih =
      Math.max(riwayat.vMaksSetelahPulih, state.kecepatanAnimasi);
    if (state.sampai || state.statusGerak === 'unreachable') break;
  }
  return { state, riwayat };
}

console.log('Collision, sliding & recovery');
// 1. diagonal tabrak meja -> meluncur menyamping, lalu sampai tujuan
{
  const meja = [{ x: 0, z: 0, w: 3, d: 1, tinggi: 1.1, nama: 'meja' }];
  const r = F.sweptAABB({ x: -1, y: 0, z: 1.6 }, { x: 1.5, y: 0, z: -0.5 },
    { x: F.RADIUS_KAPSUL, z: F.RADIUS_KAPSUL }, meja);
  cek('1a diagonal ke meja meluncur samping (tidak berhenti total)',
    r.pos.x > 1.2 && r.pos.z >= 0.5 + F.RADIUS_KAPSUL - 0.01 && r.meluncur,
    `(${r.pos.x.toFixed(2)},${r.pos.z.toFixed(2)})`);
  cek('1b kontak debug: titik+normal+penghalang',
    r.kontak.length > 0 && r.kontak[0].penghalang === 'meja' &&
    r.kontak[0].normal.z === 1 && typeof r.kontak[0].titik.x === 'number',
    JSON.stringify(r.kontak[0]));
  const { state, riwayat } = jalanSampai(
    { id: 'a', x: -2.2, z: 1.4, y: 0, hadap: 0, kecepatanAktual: 0 },
    { x: 2.2, z: -1.4 }, { penghalang: meja, kecepatan: 1.55 }, 14);
  cek('1c jalan diagonal mengelilingi meja sampai tujuan',
    Math.hypot(state.x - 2.2, state.z + 1.4) < 0.25 && riwayat.meluncur,
    `(${state.x.toFixed(2)},${state.z.toFixed(2)}) status=${[...riwayat.status]}`);
  cek('1d tanpa teleport selama sliding/recovery',
    riwayat.maksLangkah < 0.12, 'langkah maks ' + riwayat.maksLangkah.toFixed(3));
}
// 2. meluncur dinding vertikal: komponen sejajar dinding dipertahankan
{
  const dinding = [{ x: 1.2, z: 0, w: 0.4, d: 9, tinggi: 3, nama: 'dinding' }];
  const r = F.sweptAABB({ x: 0, y: 0, z: -2.5 }, { x: 2, y: 0, z: 2.5 },
    { x: F.RADIUS_KAPSUL, z: F.RADIUS_KAPSUL }, dinding);
  cek('2 wall sliding: z tetap maju, x tertahan di permukaan',
    r.pos.z > 2.2 && r.pos.x <= 1.0 - F.RADIUS_KAPSUL + 0.01 && r.meluncur,
    `(${r.pos.x.toFixed(2)},${r.pos.z.toFixed(2)})`);
}
// 3. terjebak sudut (head-on ke tembok, tanpa komponen samping) ->
//    STUCK terdeteksi -> replanning -> sampai; bergerak lagi setelahnya
{
  const tembok = [
    { x: 0, z: 0, w: 4, d: 0.4, tinggi: 3, nama: 'tembok' },
    { x: 2.2, z: 1, w: 0.4, d: 2.4, tinggi: 3, nama: 'dinding sudut' }];
  const { state, riwayat } = jalanSampai(
    { id: 'b', x: 1.6, z: 1.8, y: 0, hadap: Math.PI, kecepatanAktual: 0 },
    { x: 1.6, z: -1.8 }, { penghalang: tembok, kecepatan: 1.55 }, 25);
  cek('3a terjebak sudut: recovery terjadi (RECOVERING)',
    riwayat.status.has('RECOVERING'), [...riwayat.status].join(','));
  cek('3b setelah recovery bergerak lagi & sampai tujuan',
    riwayat.vMaksSetelahPulih > 0.5 &&
    Math.hypot(state.x - 1.6, state.z + 1.8) < 0.25,
    `v=${riwayat.vMaksSetelahPulih.toFixed(2)} akhir=(${state.x.toFixed(2)},${state.z.toFixed(2)}) percobaan=${state.percobaanPemulihan}`);
  cek('3c percobaan pemulihan terbatas & tanpa teleport',
    state.percobaanPemulihan <= 3 && riwayat.maksLangkah < 0.12);
}
// 4. berpapasan lorong sempit: steering + pisah, tidak tumpuk, lewat
{
  const dinding = [
    { x: 0, z: 1.05, w: 9, d: 0.4, tinggi: 3, nama: 'dinding utara' },
    { x: 0, z: -1.05, w: 9, d: 0.4, tinggi: 3, nama: 'dinding selatan' }];
  let a = { id: 'a', x: -2.6, z: 0, y: 0, hadap: Math.PI / 2, kecepatanAktual: 0 };
  let b = { id: 'b', x: 2.6, z: 0, y: 0, hadap: -Math.PI / 2, kecepatanAktual: 0 };
  let jarakMin = Infinity;
  for (let i = 0; i < 30 * 14; i++) {
    a = F.gerakLangkah(a, { x: 2.6, z: 0 }, DT,
      { penghalang: dinding, karakterLain: [b] });
    b = F.gerakLangkah(b, { x: -2.6, z: 0 }, DT,
      { penghalang: dinding, karakterLain: [a] });
    const pisah = F.pisahAntarkarakter(
      [{ id: 'a', x: a.x, z: a.z }, { id: 'b', x: b.x, z: b.z }],
      0.62, { penghalang: dinding });
    a.x = pisah[0].x; a.z = pisah[0].z; b.x = pisah[1].x; b.z = pisah[1].z;
    jarakMin = Math.min(jarakMin, Math.hypot(a.x - b.x, a.z - b.z));
    if (a.x > 2.3 && b.x < -2.3) break;
  }
  cek('4 lorong sempit: berpapasan lewat tanpa tumpuk/menembus dinding',
    a.x > 2.3 && b.x < -2.3 && jarakMin >= 0.45 &&
    Math.abs(a.z) < 0.55 && Math.abs(b.z) < 0.55,
    `a=(${a.x.toFixed(2)},${a.z.toFixed(2)}) b=(${b.x.toFixed(2)},${b.z.toFixed(2)}) jarakMin=${jarakMin.toFixed(2)}`);
}
// 5. objek berpindah menghalangi jalur -> periksaJalur + replanning
{
  const jalurAwal = [{ x: -3, z: 0 }, { x: 3, z: 0 }];
  const kotakBaru = [{ x: 0.8, z: 0, w: 0.8, d: 2.4, tinggi: 1.6, nama: 'lemari pindah' }];
  const periksa = F.periksaJalur(jalurAwal, kotakBaru);
  cek('5a periksaJalur mendeteksi jalur terhalang objek baru',
    periksa.terhalang && periksa.penghalang.includes('lemari pindah') &&
    periksa.titikHalang !== null);
  cek('5b periksaJalur aman bila tidak ada penghalang baru',
    F.periksaJalur(jalurAwal, []).aman);
  const { state, riwayat } = jalanSampai(
    { id: 'c', x: -3, z: 0, y: 0, hadap: Math.PI / 2, kecepatanAktual: 0 },
    jalurAwal, { penghalang: [], kecepatan: 1.55 }, 16,
    t => ({ penghalang: t > 0.8 ? kotakBaru : [], kecepatan: 1.55 }));
  cek('5c replanning dinamis: memutar lemari & sampai',
    Math.hypot(state.x - 3, state.z) < 0.25 &&
    (riwayat.status.has('RECOVERING') || riwayat.meluncur),
    `akhir=(${state.x.toFixed(2)},${state.z.toFixed(2)}) status=${[...riwayat.status]}`);
}
// 6. tujuan tak tercapai -> unreachable + penyebab, diam stabil
{
  const kurung = [
    { x: 0, z: -2, w: 5, d: 0.4, tinggi: 3, nama: 'utara' },
    { x: 0, z: 2, w: 5, d: 0.4, tinggi: 3, nama: 'selatan' },
    { x: -2.5, z: 0, w: 0.4, d: 4.4, tinggi: 3, nama: 'barat' },
    { x: 2.5, z: 0, w: 0.4, d: 4.4, tinggi: 3, nama: 'timur' }];
  let st = { id: 'd', x: 5, z: 0, y: 0, hadap: -Math.PI / 2, kecepatanAktual: 0 };
  const posisiAkhir = [];
  for (let i = 0; i < 30 * 12; i++) {
    st = F.gerakLangkah(st, { x: 0, z: 0 }, DT,
      { penghalang: kurung, terimaAlternatif: false });
    if (i > 30 * 11) posisiAkhir.push({ x: st.x, z: st.z });
    if (st.statusGerak === 'unreachable' && i > 30 * 11) break;
  }
  const goyang = Math.max(...posisiAkhir.map(p =>
    Math.hypot(p.x - posisiAkhir[0].x, p.z - posisiAkhir[0].z)));
  cek('6a unreachable dilaporkan + penyebab',
    st.statusGerak === 'unreachable' && !!st.penyebab,
    st.penyebab || '');
  cek('6b unreachable: diam stabil, tidak bergetar/loop percobaan',
    goyang < 0.01 && st.percobaanPemulihan <= 3,
    `goyang=${goyang.toFixed(3)} percobaan=${st.percobaanPemulihan}`);
  // pintu dibuka: penghalang hilang -> bergerak lagi ke tujuan sama
  const lanjut = jalanSampai(st, { x: 0, z: 0 },
    { penghalang: [], terimaAlternatif: false }, 10);
  cek('6c penghalang hilang (pintu dibuka): bergerak lagi & sampai',
    Math.hypot(lanjut.state.x, lanjut.state.z) < 0.25,
    `akhir=(${lanjut.state.x.toFixed(2)},${lanjut.state.z.toFixed(2)})`);
}
// 7. anti tunneling kecepatan tinggi, objek tipis
{
  const tipis = [{ x: 0, z: 0, w: 6, d: 0.08, tinggi: 3, nama: 'papan tipis' }];
  const r = F.sweptAABB({ x: 0, y: 0, z: 3 }, { x: 0, y: 0, z: -3 },
    { x: F.RADIUS_KAPSUL, z: F.RADIUS_KAPSUL }, tipis);
  cek('7a swept CCD: lompatan 6 satuan tidak menembus papan 0.08',
    r.pos.z >= 0.04 + F.RADIUS_KAPSUL - 0.01, 'z=' + r.pos.z.toFixed(3));
  const tipisPanjang = [{ x: 0, z: 0, w: 30, d: 0.08, tinggi: 3, nama: 'papan panjang' }];
  let st = { id: 'e', x: 0, z: 2.5, y: 0, hadap: Math.PI, kecepatanAktual: 12 };
  for (let i = 0; i < 90; i++)
    st = F.gerakLangkah(st, { x: 0, z: -2.5 }, DT,
      { penghalang: tipisPanjang, kecepatan: 12, terimaAlternatif: false });
  cek('7b gerak 12 u/dtk tidak tunneling',
    st.z >= 0.04 + F.RADIUS_KAPSUL - 0.02, 'z=' + st.z.toFixed(3));
}
// 8. PelacakMacet: berhenti sengaja bukan stuck; sliding bukan stuck
{
  const pelacak = new F.PelacakMacet();
  let hasil;
  for (let i = 0; i < 90; i++)
    hasil = pelacak.update({ pos: { x: 0, z: 0 }, tujuan: { x: 3, z: 0 },
      perintahJalan: false, tabrak: ['meja'], dt: DT });
  cek('8a berhenti sengaja tidak pernah STUCK',
    hasil.status === 'diam' && !hasil.macet);
  const p2 = new F.PelacakMacet();
  for (let i = 0; i < 90; i++)
    hasil = p2.update({ pos: { x: 0, z: 0 }, tujuan: { x: 3, z: 0 },
      perintahJalan: true, tabrak: ['meja'], tertahan: true, dt: DT });
  cek('8b perintah jalan + diam + tabrak berulang = STUCK + penyebab',
    hasil.status === 'STUCK' && /meja/.test(hasil.penyebab), hasil.penyebab);
  const p3 = new F.PelacakMacet();
  for (let i = 0; i < 90; i++)
    hasil = p3.update({ pos: { x: i * DT * 1.2, z: 0.84 },
      tujuan: { x: 3, z: -1 }, perintahJalan: true,
      tabrak: ['meja'], dt: DT });
  cek('8c meluncur menyusuri meja (bergerak berarti) bukan STUCK',
    !hasil.macet, hasil.status);
}
// 9. multi-kontak sudut + depenetration terbatas
{
  const sudut = [
    { x: 0, z: -0.2, w: 5, d: 0.4, tinggi: 3, nama: 'dinding A' },
    { x: 2.2, z: 1.5, w: 0.4, d: 3.4, tinggi: 3, nama: 'dinding B' }];
  let pos = { x: 1.2, y: 0, z: 1.6 };
  let stabil = true, sbl = null;
  for (let i = 0; i < 60; i++) {
    const r = F.sweptAABB(pos, { x: pos.x + 0.04, y: 0, z: pos.z - 0.04 },
      { x: F.RADIUS_KAPSUL, z: F.RADIUS_KAPSUL }, sudut);
    pos = r.pos;
    if (sbl && i > 40 && Math.hypot(pos.x - sbl.x, pos.z - sbl.z) > 0.01)
      stabil = false;
    sbl = { x: pos.x, z: pos.z };
  }
  cek('9a sudut multi-collider: berhenti stabil tanpa getar',
    stabil && !F.titikDiDalamPenghalang(pos.x, pos.z, sudut, F.RADIUS_KAPSUL - 0.02),
    `(${pos.x.toFixed(2)},${pos.z.toFixed(2)})`);
  const kotakBesar = [{ x: 0, z: 0, w: 6, d: 6, tinggi: 3, nama: 'bangunan' }];
  let dalam = { x: 0, y: 0, z: 0 };
  const r1 = F.sweptAABB(dalam, dalam,
    { x: F.RADIUS_KAPSUL, z: F.RADIUS_KAPSUL }, kotakBesar);
  cek('9b depenetration per panggilan terbatas (tidak terlempar)',
    r1.terdorong <= 0.56 && r1.penetrasi > 1,
    `terdorong=${r1.terdorong.toFixed(2)} penetrasi=${r1.penetrasi.toFixed(2)}`);
  dalam = r1.pos;
  for (let i = 0; i < 30; i++)
    dalam = F.sweptAABB(dalam, dalam,
      { x: F.RADIUS_KAPSUL, z: F.RADIUS_KAPSUL }, kotakBesar).pos;
  cek('9c depenetration bertahap akhirnya keluar kotak',
    !F.titikDiDalamPenghalang(dalam.x, dalam.z, kotakBesar, F.RADIUS_KAPSUL - 0.02));
}
// 10. rencanakanUlang alternatif aman
{
  const meja = [{ x: 0, z: -1, w: 2.4, d: 1, tinggi: 1.1, nama: 'meja' }];
  const h = F.rencanakanUlang({ x: 0, z: 2.5 }, { x: 0, z: -1 }, meja);
  cek('10 tujuan di dalam meja: jalur alternatif ke titik aman + penyebab',
    h.status === 'alternatif' && h.titikBerhenti &&
    !F.titikDiDalamPenghalang(h.titikBerhenti.x, h.titikBerhenti.z, meja,
      F.RADIUS_KAPSUL - 0.02) && /meja/.test(h.penyebab), h.penyebab);
}

console.log('Gesture natural');
// 11. arc tangan tidak lurus & tidak menembus badan
{
  const awal = { x: -0.42, y: 1.15, z: 0.08 };
  const akhir = { x: -0.2, y: 1.32, z: 0.72 };
  const tengah = G.titikArcTangan(awal, akhir, 0.5, { badan: { x: 0, z: 0, radius: 0.34 } });
  let minJarakBadan = Infinity;
  for (let i = 0; i <= 20; i++) {
    const p = G.titikArcTangan(awal, akhir, i / 20, { badan: { x: 0, z: 0, radius: 0.34 } });
    minJarakBadan = Math.min(minJarakBadan, Math.hypot(p.x, p.z));
  }
  const ujung = G.titikArcTangan(awal, akhir, 1, {});
  cek('11a arc tangan menyimpang dari garis lurus',
    tengah.simpangan > 0.07, 'simpangan=' + tengah.simpangan.toFixed(3));
  cek('11b arc tidak menembus badan & ujung tepat di target',
    minJarakBadan >= 0.33 &&
    Math.hypot(ujung.x - akhir.x, ujung.y - akhir.y, ujung.z - akhir.z) < 1e-9,
    'minJarakBadan=' + minJarakBadan.toFixed(2));
}
// 12. fase gesture berurutan + antisipasi + jeda lapisan
{
  const terlihat = [], indeks = [];
  let bobotMin = 1;
  for (let pr = 0; pr <= 1.0001; pr += 0.02) {
    const f = G.faseGesture('ambil', Math.min(1, pr), { id: 'dimas' });
    if (!terlihat.includes(f.fase)) terlihat.push(f.fase);
    indeks.push(f.indeksFase);
    bobotMin = Math.min(bobotMin, f.bobot);
  }
  const berurutan = indeks.every((v, i) => i === 0 || v >= indeks[i - 1]);
  cek('12a fase berurutan persiapan->...->pemulihan, semua muncul',
    berurutan && G.FASE_URUTAN.every(f => terlihat.includes(f)),
    terlihat.join('>'));
  cek('12b antisipasi: bobot mundur kecil sebelum gerakan utama',
    bobotMin < -0.02, 'bobotMin=' + bobotMin.toFixed(3));
  const naik = G.faseGesture('menunjuk', 0.3, { id: 'dimas' });
  cek('12c mata/kepala memimpin, tangan menyusul (koordinasi)',
    naik.bobotMata > naik.bobotKepala && naik.bobotKepala > naik.bobotTangan,
    `mata=${naik.bobotMata.toFixed(2)} kepala=${naik.bobotKepala.toFixed(2)} tangan=${naik.bobotTangan.toFixed(2)}`);
  const kontak = G.faseGesture('serahkan', 0.55, { id: 'sari' });
  cek('12d fase kontak terdeteksi untuk serahkan', kontak.kontak, kontak.fase);
}
// 13. IK mencapai target, siku masuk akal; rangkaian ambil berurutan
{
  const bahu = { x: -0.36, y: 2.11, z: 0 };
  const target = { x: -0.25, y: 1.45, z: 0.55 };
  const ik = G.ikTanganNatural(bahu, target,
    { kontakTitik: target, bobotKontak: 1 });
  const dAtas = Math.hypot(ik.siku.x - bahu.x, ik.siku.y - bahu.y, ik.siku.z - bahu.z);
  const dBawah = Math.hypot(ik.tangan.x - ik.siku.x, ik.tangan.y - ik.siku.y,
    ik.tangan.z - ik.siku.z);
  cek('13a IK tangan mencapai target gelas',
    ik.tercapai && Math.hypot(ik.tangan.x - target.x, ik.tangan.y - target.y,
      ik.tangan.z - target.z) < 0.02 && ik.kontak);
  cek('13b siku masuk akal: panjang tulang utuh, siku di bawah-belakang',
    Math.abs(dAtas - 0.4875) < 0.01 && Math.abs(dBawah - 0.4875) < 0.01 &&
    ik.siku.y < bahu.y && ik.siku.z < ik.tangan.z &&
    ik.sikuX < -0.1 && ik.sikuX > -2.4,
    `siku=(${ik.siku.x.toFixed(2)},${ik.siku.y.toFixed(2)},${ik.siku.z.toFixed(2)}) sikuX=${ik.sikuX.toFixed(2)}`);
  const ambil = G.rangkaianAmbil(0.66, { id: 'dimas' });
  cek('13c rangkaian ambil: kontak+genggaman di fase kontak, urutan tahap',
    ambil.kontak && ambil.genggaman > 0.3 &&
    ambil.urutan.map(u => u.tahap).join(',') ===
      'mata,bahu,lengan,siku,pergelangan,kontak,genggaman',
    `fase=${ambil.fase} genggaman=${ambil.genggaman.toFixed(2)}`);
  const jauh = G.ikTanganNatural(bahu, { x: 0, y: 1, z: 3 }, {});
  cek('13d target di luar jangkauan: tercapai=false, tangan sejauh mungkin',
    !jauh.tercapai && jauh.jarak > 2);
}
// 14. timing deterministik per karakter
{
  const d1 = G.durasiGesture('lambai', { id: 'dimas' });
  const d2 = G.durasiGesture('lambai', { id: 'dimas' });
  const lain = ['sari', 'budi', 'rina', 'joko', 'tuti']
    .map(id => G.durasiGesture('lambai', { id }));
  cek('14a durasi deterministik: id sama = sama persis (render konsisten)',
    d1 === d2, d1.toFixed(3));
  cek('14b durasi bervariasi antar karakter',
    new Set(lain.map(d => d.toFixed(3))).size >= 4 &&
    lain.some(d => Math.abs(d - d1) > 0.03),
    lain.map(d => d.toFixed(2)).join(','));
  const f1 = G.faseGesture('ambil', 0.4, { id: 'dimas' });
  const f2 = G.faseGesture('ambil', 0.4, { id: 'dimas' });
  cek('14c fase deterministik', f1.bobot === f2.bobot &&
    f1.batas.join() === f2.batas.join());
}
// 15. emosi & idle beda pose; tangan kebanyakan diam
{
  const sedih = G.emosiBahasaTubuh('sedih', 1, 1.3, { id: 'sari' });
  const senang = G.emosiBahasaTubuh('senang', 1, 1.3, { id: 'sari' });
  const marah = G.emosiBahasaTubuh('marah', 1, 1.3, { id: 'sari' });
  const lelah = G.emosiBahasaTubuh('lelah', 1, 1.3, { id: 'sari' });
  cek('15a emosi beda pose tubuh (sedih menunduk, senang tegak, marah menegang)',
    sedih.kepalaX > 0.12 && senang.kepalaX < 0 && marah.sikuKananX < -0.3 &&
    lelah.akarY < sedih.akarY);
  cek('15b intensitas emosi menskalakan pose',
    G.emosiBahasaTubuh('sedih', 0.3, 1.3, { id: 'sari' }).kepalaX <
    sedih.kepalaX * 0.5);
  const menunggu = G.idleKontekstual('menunggu', 4.2, { id: 'budi' });
  const dengar = G.idleKontekstual('mendengarkan', 4.2, { id: 'budi' });
  const santai = G.idleKontekstual('santai', 4.2, { id: 'budi' });
  cek('15c idle kontekstual beda: menunggu menoleh, mendengarkan condong diam',
    Math.abs((menunggu.kepalaY || 0) - (dengar.kepalaY || 0)) > 0.05 &&
    dengar.badanX > (santai.badanX || 0) &&
    Math.abs(dengar.bahuKananX) < 0.03);
  const poseSedih = G.hitung({ animasi: 'idle', ekspresi: 'sedih', id: 'sari' }, 2, 0, 0);
  cek('15d hitung: sedih tangan tetap rendah (tidak terangkat lebay)',
    poseSedih.bahuKananX > -0.45 && poseSedih.kepalaX > 0.05,
    `bahuKananX=${poseSedih.bahuKananX.toFixed(2)}`);
}
// 16. lapisan gerak: gesture tidak mengubah seluruh tubuh; bawa objek
{
  const dasar = G.lapisanGerak({ id: 'dimas', animasi: 'idle' }, 1.0);
  const tunjuk = G.lapisanGerak({ id: 'dimas', animasi: 'idle',
    gesture: 'menunjuk', gestureT: 0.9, gestureDurasi: 2 }, 1.0);
  cek('16a lapisan: lengan gesture bergerak, lengan lain & badan hampir diam',
    Math.abs(tunjuk.arm.bahuKananX - dasar.arm.bahuKananX) > 0.3 &&
    Math.abs(tunjuk.arm.bahuKiriX - dasar.arm.bahuKiriX) < 0.05 &&
    Math.abs(tunjuk.body.badanX - dasar.body.badanX) < 0.09);
  const bawa = G.lapisanGerak({ id: 'dimas', animasi: 'jalan',
    bawaObjek: true, gesture: 'lambai', gestureT: 0.7, gestureDurasi: 1.6 }, 1.0);
  cek('16b jalan+bawa objek: kontak lengan pembawa terjaga, gesture tangan bebas',
    bawa.kontakTerjaga && Math.abs(bawa.arm.bahuKananX + 0.52) < 0.05 &&
    bawa.sisiGesture === 'Kiri');
  const poseBawa = G.hitung({ animasi: 'jalan', bawaObjek: true,
    gesture: 'lambai', gestureT: 0.7, gestureDurasi: 1.6, id: 'dimas' }, 1, 2, 1);
  cek('16c hitung bawa objek: lengan pembawa terkunci pose pegang',
    Math.abs(poseBawa.bahuKananX + 0.52) < 0.18,
    'bahuKananX=' + poseBawa.bahuKananX.toFixed(2));
  cek('16d preset kualitas mengubah parameter hitung',
    G.presetKualitas('preview').microActing === 0 &&
    G.presetKualitas('cinematic').microActing >
      G.presetKualitas('standard').microActing &&
    G.lapisanGerak({ id: 'x', kualitas: 'preview' }, 1).secondary.microTangan === 0);
}
// 17. transisi blending kontinu + inertia (anti teleport tangan)
{
  const pencampur = G.buatPencampurGerak({ kualitas: 'cinematic' });
  pencampur.reset(G.poseKosong());
  let sbl = pencampur.pose, maksDelta = 0, pose;
  for (let i = 0; i < 60; i++) {
    pose = pencampur.update(Object.assign(G.poseKosong(),
      { bahuKananX: -1.5, kepalaY: 0.6 }), DT);
    maksDelta = Math.max(maksDelta,
      Math.abs(pose.bahuKananX - sbl.bahuKananX));
    sbl = pose;
  }
  cek('17a blending pegas: tanpa lompatan, konvergen ke target',
    maksDelta < 0.22 && Math.abs(pose.bahuKananX + 1.5) < 0.06,
    `maksDelta/frame=${maksDelta.toFixed(3)} akhir=${pose.bahuKananX.toFixed(2)}`);
  const a = G.poseKosong(), b = Object.assign(G.poseKosong(), { bahuKananX: -1.2 });
  cek('17b blendPose ujung tepat & tengah di antara',
    G.blendPose(a, b, 0).bahuKananX === 0 &&
    Math.abs(G.blendPose(a, b, 1).bahuKananX + 1.2) < 1e-9 &&
    G.blendPose(a, b, 0.5).bahuKananX < -0.2 &&
    G.blendPose(a, b, 0.5).bahuKananX > -1.0);
  // kontinuitas pose gesture antar frame (tidak ada teleport sendi)
  let poseSbl = null, lompatan = 0;
  for (let t = 0; t <= 2.4; t += DT) {
    const p = G.hitung({ animasi: 'idle', gesture: 'serahkan',
      gestureT: t, gestureDurasi: 2.4, id: 'dimas' }, t, 0, 0);
    if (poseSbl) for (const k of G.KUNCI)
      lompatan = Math.max(lompatan, Math.abs(p[k] - poseSbl[k]));
    poseSbl = p;
  }
  cek('17c pose serahkan kontinu antar frame', lompatan < 0.12,
    'lompatan maks=' + lompatan.toFixed(3));
}
// 18. director maksud
{
  const semua = ['jalan', 'ambil', 'serahkan', 'dengarkan', 'tunjuk',
    'pikir', 'menoleh', 'duduk', 'bangkit', 'bicara'];
  const hasil = semua.map(m => G.terjemahMaksud({ maksud: m, id: 'dimas' }));
  cek('18a semua maksud diterjemahkan ke gesture/postur/animasi',
    hasil.every(h => h.keadaan && (h.gesture || h.postur || h.animasi)) &&
    hasil[1].gesture === 'ambil' && hasil[7].postur === 'duduk' &&
    hasil[0].animasi === 'jalan');
  const kiri = G.terjemahMaksud({ maksud: 'tunjuk', handPreference: 'kiri',
    intensity: 0.9, speed: 1.4, target: 0.5, id: 'sari' });
  cek('18b director menghormati tangan/intensitas/kecepatan/target',
    kiri.handPreference === 'kiri' && kiri.lihatYaw === 0.5 &&
    kiri.durasi < G.durasiGesture('menunjuk', { id: 'sari' }));
  const pose = G.hitung({ maksud: { maksud: 'ambil', intensity: 0.8 },
    gestureT: 1.0, id: 'dimas' }, 1, 0, 0);
  cek('18c hitung menerima maksud langsung (JSON lama tetap jalan)',
    pose.bahuKananX < -0.3, 'bahuKananX=' + pose.bahuKananX.toFixed(2));
  const tatap = G.koordinasiTatap(0.8, 0.1, 0.05);
  const tatapAkhir = G.koordinasiTatap(0.8, 0.1, 2);
  cek('18d koordinasi tatap: mata dulu, badan terakhir',
    tatap.bobotMata > tatap.bobotKepala &&
    tatap.bobotKepala >= tatap.bobotBadan &&
    tatapAkhir.bobotBadan > 0.9);
}

{
  const ccd = G.ccdIkTangan({x:0,y:1.4}, {x:0.25,y:1.05}, {x:0.3,y:0.7},
    {x:0.55,y:1.15}, {iterasi:16});
  cek('CCD IK tangan mencapai target (pola skinning_ik)', ccd.tercapai,
    'galat=' + ccd.galat.toFixed(3));
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
