// Pengujian logika murni Creator2D (tanpa DOM).
// Jalankan: node scripts/uji-creator2d.js
'use strict';
const C = require('../ui/modul/creator2d.js');
let lulus = 0, gagal = 0;
function cek(nama, syarat, info) {
  if (syarat) { lulus++; console.log('  ok  ', nama, info || ''); }
  else { gagal++; console.log('  GAGAL', nama, info || ''); }
}
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">' +
  '<rect width="10" height="10"/></svg>';

console.log('API ekspor');
for (const fn of ['pasang', 'namaFileKeBagian', 'gabungImporSVG',
  'ringkasKarakter', 'isiDefaultKarakter', 'sanitasiSVG']) {
  cek('Creator2D.' + fn + ' ada', typeof C[fn] === 'function');
}
cek('pasang() tanpa DOM mengembalikan null (tidak crash)',
  C.pasang(null) === null && C.pasang({}) === null);
cek('ekspresi cadangan = 13', C.EKSPRESI_CADANGAN.length === 13,
  C.EKSPRESI_CADANGAN.join(','));

console.log('namaFileKeBagian');
const kasus = [
  ['head.svg', 'head'], ['HEAD.SVG', 'head'], ['kepala.svg', 'head'],
  ['torso.svg', 'torso'], ['badan.svg', 'torso'],
  ['arm_upper.svg', 'arm_upper'], ['lengan-atas.svg', 'arm_upper'],
  ['forearm.svg', 'forearm'], ['lengan_bawah.svg', 'forearm'],
  ['hand.svg', 'hand'], ['tangan.svg', 'hand'],
  ['leg_upper.svg', 'leg_upper'], ['paha.svg', 'leg_upper'],
  ['leg_lower.svg', 'leg_lower'], ['betis.svg', 'leg_lower'],
  ['foot.svg', 'foot'], ['sepatu.svg', 'foot'],
  ['eye.svg', 'eye'], ['mata.svg', 'eye'],
  ['brow.svg', 'brow'], ['alis.svg', 'brow'],
  ['mouth.svg', 'mouth'], ['mulut.svg', 'mouth'],
  ['hair.svg', 'hair'], ['rambut.svg', 'hair'],
  ['hair_back.svg', 'hair_back'], ['rambut-belakang.svg', 'hair_back'],
  ['accessory.svg', 'accessory'], ['tas.svg', 'accessory'],
  ['topi.svg', null], ['helm.svg', null], // topi/helm = model rambut
  ['pakaian.svg', 'clothes'],
  ['celana.svg', 'pants'],
  ['karakter-head.svg', 'head'], ['bagian_mata.svg', 'eye'],
  ['folder/sub/mouth.svg', 'mouth'], ['folder\\eye.svg', 'eye'],
  ['arm_upper_l.svg', 'arm_upper'], ['eye-kanan.svg', 'eye'],
  ['acak.svg', null], ['.svg', null], ['', null], [null, null],
  ['head.png', 'head'] // ekstensi apa pun dibuang; isi tetap divalidasi
];
for (const [file, harap] of kasus) {
  const dapat = C.namaFileKeBagian(file);
  cek(file + ' -> ' + harap, dapat === harap, 'dapat=' + dapat);
}
console.log('namaFileKeBagian menyesuaikan daftar BAGIAN resmi');
const resmi = ['head', 'armUpper', 'armUpperL', 'armUpperR', 'eyeL', 'eyeR',
  'mulut', 'rambut'];
cek('lengan_atas.svg -> armUpper',
  C.namaFileKeBagian('lengan_atas.svg', resmi) === 'armUpper');
cek('arm_upper_l.svg -> armUpperL (varian bersisi dipertahankan)',
  C.namaFileKeBagian('arm_upper_l.svg', resmi) === 'armUpperL');
cek('mata-kanan.svg -> eyeR',
  C.namaFileKeBagian('mata-kanan.svg', resmi) === 'eyeR');
cek('mouth.svg -> mulut (ejaan resmi)',
  C.namaFileKeBagian('mouth.svg', resmi) === 'mulut');
cek('hair.svg -> rambut (ejaan resmi)',
  C.namaFileKeBagian('hair.svg', resmi) === 'rambut');
cek('bagian kanonik di luar daftar resmi tetap diterima apa adanya',
  C.namaFileKeBagian('torso.svg', resmi) === 'torso');
cek('nama tak dikenal tetap null walau ada daftar resmi',
  C.namaFileKeBagian('acak.svg', resmi) === null);

console.log('gabungImporSVG');
const awal = C.isiDefaultKarakter({ id: 'uji-1', nama: 'Uji' });
const hasil = C.gabungImporSVG(awal, [
  { name: 'head.svg', text: SVG },
  { name: 'mata.svg', text: SVG },
  { name: 'acak.svg', text: SVG },
  { name: 'torso.svg', text: 'bukan svg sama sekali' },
  { name: 'mouth.svg', text: '' },
  null
]);
cek('2 file diterima', hasil.diterima.length === 2,
  JSON.stringify(hasil.diterima));
cek('4 file dilewati dengan alasan', hasil.dilewati.length === 4 &&
  hasil.dilewati.every(d => d.alasan), JSON.stringify(hasil.dilewati));
cek('asetSVG terisi head+eye',
  hasil.karakter.asetSVG.head === SVG && hasil.karakter.asetSVG.eye === SVG);
cek('karakter masukan tidak dimutasi',
  Object.keys(awal.asetSVG).length === 0);
cek('identitas karakter dipertahankan',
  hasil.karakter.id === 'uji-1' && hasil.karakter.nama === 'Uji');
const hasilResmi = C.gabungImporSVG(awal,
  [{ name: 'lengan_atas.svg', text: SVG }], resmi);
cek('impor memakai nama bagian resmi',
  !!hasilResmi.karakter.asetSVG.armUpper);
const jahat = '<svg onload="alert(1)"><script>alert(2)</script>' +
  '<a href="javascript:alert(3)"><rect width="5" height="5"/></a></svg>';
const hasilJahat = C.gabungImporSVG(awal, [{ name: 'head.svg', text: jahat }]);
const bersih = hasilJahat.karakter.asetSVG.head;
cek('SVG impor disanitasi (script/on*/javascript: dibuang)',
  !/<script/i.test(bersih) && !/onload/i.test(bersih) &&
  !/javascript:/i.test(bersih) && /<rect/.test(bersih), bersih);
cek('daftar file kosong/rusak aman',
  C.gabungImporSVG(awal, null).diterima.length === 0 &&
  C.gabungImporSVG(null, []).karakter.versi === 1);

console.log('isiDefaultKarakter');
const kosong = C.isiDefaultKarakter(null);
cek('data kosong -> skema v1 lengkap',
  kosong.versi === 1 && !!kosong.id && !!kosong.nama &&
  kosong.proporsi.kepala === 1 && kosong.warna.kulit.startsWith('#') &&
  kosong.model.mata && kosong.ekspresiBawaan === 'netral' &&
  typeof kosong.asetSVG === 'object');
const rusak = C.isiDefaultKarakter({
  nama: '  ', proporsi: { kepala: 99, panjangKaki: 'x' },
  warna: { kulit: 'merah', rambut: '#AABBCC' },
  outline: { tebal: -5 }, asetSVG: 'bukan objek', thumbnail: 42
});
cek('proporsi dijepit ke rentang validasi & nilai rusak ke default',
  rusak.proporsi.kepala === 1.6 && rusak.proporsi.panjangKaki === 1);
cek('warna tidak valid ke default, valid dinormalkan huruf kecil',
  rusak.warna.kulit === '#f2c79b' && rusak.warna.rambut === '#aabbcc');
cek('outline tebal dijepit >= 0', rusak.outline.tebal === 0);
cek('asetSVG rusak -> {}, thumbnail non-string dibuang',
  typeof rusak.asetSVG === 'object' && !('thumbnail' in rusak));
const sinkron = C.isiDefaultKarakter({ warna: { outline: '#112233' } });
cek('warna.outline & outline.warna tersinkron',
  sinkron.outline.warna === '#112233' && sinkron.warna.outline === '#112233');
const utuh = C.isiDefaultKarakter({
  id: 'ojol-x', nama: 'Ojol X', ekspresiBawaan: 'senang',
  asetSVG: { head: SVG }, thumbnail: 'data:image/png;base64,xx'
});
cek('data valid dipertahankan (id/aset/thumbnail/ekspresi)',
  utuh.id === 'ojol-x' && utuh.asetSVG.head === SVG &&
  utuh.thumbnail.startsWith('data:') && utuh.ekspresiBawaan === 'senang');

console.log('ringkasKarakter');
const ringkas = C.ringkasKarakter(utuh);
cek('ringkasan dasar', ringkas.id === 'ojol-x' && ringkas.nama === 'Ojol X' &&
  ringkas.jumlahAset === 1 && ringkas.bagianCustom[0] === 'head' &&
  ringkas.punyaThumbnail === true);
const ringkasRusak = C.ringkasKarakter(undefined);
cek('ringkasan tahan data kosong',
  ringkasRusak.jumlahAset === 0 && !!ringkasRusak.nama &&
  ringkasRusak.punyaThumbnail === false);
const ringkasAsetRusak = C.ringkasKarakter(
  { asetSVG: { head: 'bukan svg', eye: SVG } });
cek('aset non-SVG tidak dihitung',
  ringkasAsetRusak.jumlahAset === 1 &&
  ringkasAsetRusak.bagianCustom[0] === 'eye');

console.log('selaras kontrak Karakter2D asli');
cek('BAGIAN_KANONIK = kunci rig asli (eyeL/armUpperR/feetL/...)',
  ['eyeL', 'eyeR', 'armUpperL', 'armLowerR', 'feetL', 'clothing',
    'accessory', 'neck'].every(b => C.BAGIAN_KANONIK.includes(b)));
cek('MODEL_CADANGAN punya celana & nilai asli',
  C.MODEL_CADANGAN.celana.includes('rok') &&
  C.MODEL_CADANGAN.rambut.includes('helm') &&
  C.MODEL_CADANGAN.aksesori.includes('box'));
const dgnRig = C.isiDefaultKarakter({
  model: { celana: 'rok' }, rig: { head: { layer: 30 } } });
cek('model.celana & rig dipertahankan',
  dgnRig.model.celana === 'rok' && dgnRig.rig.head.layer === 30);
const resmiAsli = C.BAGIAN_KANONIK;
cek('pakaian.svg -> clothing (ejaan resmi)',
  C.namaFileKeBagian('pakaian.svg', resmiAsli) === 'clothing');
cek('lengan_atas.svg -> armUpperL+armUpperR via ekspansi sisi', (() => {
  const h = C.gabungImporSVG(awal,
    [{ name: 'lengan_atas.svg', text: SVG }], resmiAsli);
  return !!h.karakter.asetSVG.armUpperL && !!h.karakter.asetSVG.armUpperR &&
    h.diterima[0].bagian === 'armUpperL+armUpperR';
})());
cek('eye.svg -> eyeL+eyeR; eyeL.svg tetap eyeL saja', (() => {
  const h = C.gabungImporSVG(awal, [{ name: 'eye.svg', text: SVG }],
    resmiAsli);
  const h2 = C.gabungImporSVG(awal, [{ name: 'eyeL.svg', text: SVG }],
    resmiAsli);
  return !!h.karakter.asetSVG.eyeL && !!h.karakter.asetSVG.eyeR &&
    !!h2.karakter.asetSVG.eyeL && !h2.karakter.asetSVG.eyeR;
})());
cek('sepatu.svg -> feetL+feetR', (() => {
  const h = C.gabungImporSVG(awal, [{ name: 'sepatu.svg', text: SVG }],
    resmiAsli);
  return !!h.karakter.asetSVG.feetL && !!h.karakter.asetSVG.feetR;
})());

console.log('sanitasiSVG');
cek('non-string -> string kosong', C.sanitasiSVG(null) === '' &&
  C.sanitasiSVG(42) === '');
cek('SVG bersih tidak berubah berarti',
  C.sanitasiSVG(SVG).includes('<rect'));

console.log('\n' + lulus + ' lulus, ' + gagal + ' gagal');
process.exit(gagal ? 1 : 0);
