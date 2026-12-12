// Uji v1.8: jalan natural, collider tiap panggung, interaksi, suara.
const F = require('../ui/modul/fisik.js');
const G = require('../ui/modul/gesture.js');
const I = require('../ui/modul/interaksi.js');
const S = require('../ui/modul/suara.js');
let lulus = 0, gagal = 0;
const ok = (nama, syarat, info) => { console.log((syarat ? '  ok   ' : '  GAGAL') + nama + (info ? ' ' + info : '')); syarat ? lulus++ : gagal++; };

// jalan natural: ayunan lengan/kaki dewasa wajar, kakek lebih kecil
for (const gaya of ['muda', 'dewasa', 'kakek']) {
  let maksLengan = 0, maksKaki = 0;
  for (let f = 0; f < 6.3; f += 0.2) {
    const p = G.hitung({ animasi: 'jalan', gayaJalan: gaya }, f, f, 1);
    maksLengan = Math.max(maksLengan, Math.abs(p.bahuKiriX));
    maksKaki = Math.max(maksKaki, Math.abs(p.kakiKiriX));
  }
  ok(`jalan ${gaya} ayunan wajar`, maksLengan < 0.45 && maksKaki < 0.62,
    `lengan=${maksLengan.toFixed(2)} kaki=${maksKaki.toFixed(2)}`);
}
// collider tiap panggung: jalan lurus ke dinding tidak menembus
const ujiTembok = [
  ['warung-kopi', { x: 0, z: 4 }, { x: 0, z: -6 }, 'dinding/etalase warung'],
  ['dalam-rumah', { x: 0, z: 4 }, { x: 0, z: -7 }, 'dinding belakang rumah'],
  ['pos-ronda', { x: 0, z: 3 }, { x: 0, z: -5 }, 'bangku/dinding pos'],
  ['mushola', { x: -3.4, z: 6 }, { x: -3.4, z: -6 }, 'bangunan mushola'],
  ['jalan-kampung', { x: 0, z: 0 }, { x: -14, z: 0 }, 'rumah kiri'],
  ['bengkel', { x: 0, z: 6 }, { x: 0, z: -8 }, 'meja kerja/dinding bengkel'],
  ['minimarket', { x: -2.2, z: 6 }, { x: -2.2, z: -6 }, 'etalase kaca minimarket'],
  ['lapangan', { x: -6.5, z: -4 }, { x: -6.5, z: -12 }, 'tiang bendera lapangan'],
  ['puskesmas', { x: 9, z: -1.6 }, { x: 0, z: -1.6 }, 'dinding samping puskesmas'],
  ['balai-desa', { x: 0, z: 7 }, { x: 0, z: -8 }, 'meja rapat balai desa'],
];
for (const [panggung, dari, ke, nama] of ujiTembok) {
  const penghalang = F.daftarColliderLingkungan({}, panggung);
  const hasil = F.sweptAABB(dari, ke, { x: F.RADIUS_KAPSUL, z: F.RADIUS_KAPSUL }, penghalang);
  const diDalam = F.titikDiDalamPenghalang(hasil.pos.x, hasil.pos.z, penghalang, 0.1);
  ok(`${panggung}: tidak tembus ${nama}`, !diDalam && hasil.tabrak.length > 0,
    `berhenti (${hasil.pos.x.toFixed(1)},${hasil.pos.z.toFixed(1)}) tabrak=${hasil.tabrak[0]}`);
  const jalur = F.cariJalur(dari, ke, penghalang, {});
  ok(`${panggung}: pathfinding tidak menembus`, jalur.status !== 'ok' ||
    jalur.jalur.every((t, i, a) => i === 0 || F.segmenBebas(a[i - 1], t, penghalang, F.RADIUS_KAPSUL * 0.8)),
    jalur.status);
}
// panggung baru: collider terdaftar & jalur jalan utama tetap terbuka
const ujiJalurUtama = [
  ['bengkel', { x: 0, z: 7.5 }, { x: 0, z: -2 }],
  ['minimarket', { x: 0, z: 7.5 }, { x: 0, z: -1 }],
  ['lapangan', { x: 0, z: 12 }, { x: 0, z: -6 }],
  ['puskesmas', { x: 0, z: 8.5 }, { x: 0, z: 0 }],
  ['balai-desa', { x: 0, z: 9.5 }, { x: 0, z: -1.8 }],
];
for (const [panggung, dari, ke] of ujiJalurUtama) {
  const penghalang = F.daftarColliderLingkungan({}, panggung);
  ok(`${panggung}: collider terdaftar`, penghalang.length >= 10, penghalang.length + ' collider');
  const jalur = F.cariJalur(dari, ke, penghalang, {});
  ok(`${panggung}: jalur utama terbuka`, jalur.status === 'ok', jalur.status);
}
{ // bangku penonton lapangan: gerak lurus berhenti di tribun
  const penghalang = F.daftarColliderLingkungan({}, 'lapangan');
  const hasil = F.sweptAABB({ x: 4.2, z: 4 }, { x: 4.2, z: 12 },
    { x: F.RADIUS_KAPSUL, z: F.RADIUS_KAPSUL }, penghalang);
  ok('lapangan: tidak tembus bangku penonton',
    hasil.tabrak.includes('bangku penonton') && hasil.pos.z < 8.6,
    `berhenti z=${hasil.pos.z.toFixed(1)}`);
}
// interaksi: ambil gelas mengikuti tangan, fisika jatuh tidak tembus lantai
{
  const r = I.buatRegistri ? I.buatRegistri() : I;
  r.daftarObjek({ id: 'gelas1', jenis: 'gelas', pos: { x: 0, y: 1.4, z: 0 }, fisika: { jenis: 'dinamis', massa: 0.3 } });
  const ambil = r.ambil('gelas1', 'dimas');
  ok('ambil gelas', ambil !== false);
  r.aturTangan('dimas', { kanan: { x: 1, y: 1.6, z: 1 } });
  const o = r.ambilObjek ? r.ambilObjek('gelas1') : r.objek('gelas1');
  ok('gelas mengikuti tangan', o && Math.abs(o.pos.x - 1) < 0.6, o && JSON.stringify(o.pos));
  r.letakkan('gelas1', { x: 2, y: 3, z: 0 });
  for (let i = 0; i < 120; i++) r.langkahFisika ? r.langkahFisika(1 / 60, []) : r.langkah(1 / 60, []);
  const o2 = r.ambilObjek ? r.ambilObjek('gelas1') : r.objek('gelas1');
  ok('objek jatuh berhenti di lantai', o2.pos.y >= 0 && o2.pos.y < 0.6, 'y=' + o2.pos.y.toFixed(2));
  const ik = I.ikDuaTulang({ x: 0, y: 2.1, z: 0 }, { x: 0, y: 1.4, z: 0.6 }, 0.49, 0.49);
  ok('IK dua tulang terjangkau', ik && (ik.terjangkau !== false), JSON.stringify(ik).slice(0, 80));
  const laporan = I.periksa({ pemeran: [{ id: 'a' }], adegan: [{ durasi: 2, aksi: [{ pemeran: 'a', animasi: 'jalan' }], dialog: [{ pemeran: 'a', teks: 'halo '.repeat(30), mulai: 0, durasi: 1 }] }] }, {});
  ok('inspector melaporkan masalah', Array.isArray(laporan) && laporan.length > 0, laporan.length + ' temuan');
}
// suara: scheduler cooldown + permukaan + berhenti
{
  const s = S.buatSuara({});
  const a = s.langkah('aspal', { x: 0, y: 0, z: 0 }, 1.55, { sumber: 'a' });
  const b = s.langkah('aspal', { x: 0, y: 0, z: 0 }, 1.55, { sumber: 'a' });
  ok('footstep cooldown anti-tumpuk', a === true && b === false);
  ok('kejadian kentongan', s.kejadian('kentongan', { x: 0, y: 1, z: 0 }, { sumber: 'a' }) === true);
  s.ambience('pos-ronda', 'malam', 'cerah'); s.musik('sedih', 0.4); s.ducking(true);
  ok('ambience+musik+ducking', s.status().ducking === true);
  s.berhentiSemua();
  ok('berhentiSemua bersih', s.status().sumberAktif === 0);
}
console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
