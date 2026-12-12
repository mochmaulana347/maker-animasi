// Pengujian modul pengaturan terpusat (v2.0).
// Jalankan: node scripts/uji-pengaturan.js
'use strict';
const fs = require('fs');
const path = require('path');
const P = require('../ui/modul/pengaturan.js');
const EL = require('../ui/modul/elevenlabs.js');
let lulus = 0, gagal = 0;
function cek(nama, syarat, info) {
  if (syarat) { lulus++; console.log('  ok  ', nama, info || ''); }
  else { gagal++; console.log('  GAGAL', nama, info || ''); }
}
function storagePalsu(awal) {
  const m = new Map(Object.entries(awal || {}));
  return { getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), _m: m };
}

console.log('Registry & default UI = runtime');
// --- baca nilai awal panel dari index.html, bandingkan dgn registry ---
const html = fs.readFileSync(path.join(__dirname, '..', 'ui', 'index.html'), 'utf8');
function nilaiAwalPanel(elId) {
  // seg button group (rasio, kecepatanQC)
  const seg = html.match(new RegExp('id="' + elId + '">([\\s\\S]*?)</div>'));
  if (seg && seg[1].includes('data-v')) {
    const tombol = [...seg[1].matchAll(/<button data-v="([^"]+)"([^>]*)>/g)];
    const on = tombol.find(t => /class="on"/.test(t[2])) || tombol[0];
    return on && on[1];
  }
  const sel = html.match(new RegExp('<select id="' + elId + '">([\\s\\S]*?)</select>'));
  if (sel) {
    const opsi = [...sel[1].matchAll(/<option(?: value="([^"]*)")?([^>]*)>([^<]*)</g)];
    if (!opsi.length) return undefined; // diisi runtime (panggung, elModel)
    const pilih = opsi.find(o => /\bselected\b/.test(o[2])) || opsi[0];
    return pilih[1] !== undefined ? pilih[1] : pilih[3].trim();
  }
  const input = html.match(new RegExp('<input[^>]*id="' + elId + '"[^>]*>'));
  if (input) {
    if (/type="checkbox"/.test(input[0])) return /\bchecked\b/.test(input[0]);
    const v = input[0].match(/value="([^"]*)"/);
    return v ? v[1] : ''; // teks kosong (folderHasil)
  }
  return undefined;
}
let terbanding = 0;
for (const r of P.REGISTRY) {
  if (!r.el) continue;
  const awal = nilaiAwalPanel(r.el);
  if (awal === undefined) continue;
  terbanding++;
  const sama = typeof r.default === 'boolean' ? awal === r.default
    : String(awal) === String(r.default);
  if (!sama) cek('default ' + r.id + ' = panel #' + r.el, false,
    'registry=' + r.default + ' panel=' + awal);
}
cek('default registry = nilai awal index.html (' + terbanding + ' elemen terbanding)',
  terbanding >= 35, terbanding + ' elemen');
const reg = id => P.REGISTRY.find(r => r.id === id);
cek('default panggung ada di pilihan registry',
  reg('panggung').pilihan.some(p => p.nilai === reg('panggung').default));
cek('default model ElevenLabs = MODEL_BAWAAN modul elevenlabs',
  reg('elModel').default === EL.MODEL_BAWAAN, reg('elModel').default);
cek('tidak ada kunci API di registry',
  !P.REGISTRY.some(r => /kunci|api[-_ ]?key|token|secret/i.test(r.id)));
cek('semua registry lengkap (kategori/tipe/nama/deskripsi/dampak/kataKunci/tingkat/kebutuhan)',
  P.REGISTRY.every(r => P.KATEGORI.includes(r.kategori) &&
    ['pilihan', 'rentang', 'centang', 'teks'].includes(r.tipe) && r.nama &&
    r.deskripsi && r.dampak && r.kataKunci.length &&
    ['simple', 'advanced', 'developer'].includes(r.tingkat) &&
    ['langsung', 'reload', 'restart', 'unsupported'].includes(r.kebutuhan) &&
    (r.tipe !== 'pilihan' || r.pilihan.some(p => p.nilai === r.default)) &&
    (r.tipe !== 'rentang' || (r.min <= r.default && r.default <= r.max && r.step > 0))),
  P.REGISTRY.length + ' pengaturan');
cek('id registry unik', new Set(P.REGISTRY.map(r => r.id)).size === P.REGISTRY.length);

console.log('Simple Mode memetakan ke teknis');
{
  const s = storagePalsu();
  const pg = P.buatPengaturan({ storage: s });
  cek('awal semua default', pg.daftar().every(r => r.status === 'default'));
  let h = pg.terapkanPresetSimple('kualitasVisual', 'low');
  cek('Kualitas Visual Rendah -> bayangan mati, DOF/grain/blur 0',
    h.ok && pg.nilai('kualitasVisual') === 'low' && pg.nilai('bayangan') === 0 &&
    pg.nilai('cineDof') === 0 && pg.nilai('cineGrain') === 0 && pg.nilai('cineBlur') === 0,
    'berubah: ' + h.berubah.join(','));
  h = pg.terapkanPresetSimple('kualitasVisual', 'medium');
  cek('Kualitas Visual Sedang -> kembali persis default panel',
    pg.nilai('bayangan') === 2048 && pg.nilai('cineTotal') === 1 &&
    pg.nilai('cineDof') === 0.25 && pg.status('bayangan') === 'default');
  h = pg.terapkanPresetSimple('kualitasAnimasi', 'cinematic');
  cek('Kualitas Animasi Cinematic -> halus 1.35, gerak 1.15, kamera 0.8, fisik on',
    pg.nilai('cineHalus') === 1.35 && pg.nilai('cineGerak') === 1.15 &&
    pg.nilai('kecKamera') === 0.8 && pg.nilai('fisikOn') === true);
  h = pg.terapkanPresetSimple('kualitasAnimasi', 'preview');
  cek('Kualitas Animasi Preview -> fisik off, wajah 0.7',
    pg.nilai('fisikOn') === false && pg.nilai('intensitasWajah') === 0.7);
  h = pg.terapkanPresetSimple('performa', 'kualitas');
  cek('Prioritas Kualitas -> 1080p, bayangan 4096, perluReload (resolusi)',
    pg.nilai('resolusi') === 1080 && pg.nilai('bayangan') === 4096 &&
    pg.nilai('prioritasPerforma') === 'kualitas' && h.perluReload === true);
  h = pg.terapkanPresetSimple('performa', 'fps');
  cek('Prioritas FPS -> 720p, bayangan 1024, mode cepat',
    pg.nilai('resolusi') === 720 && pg.nilai('bayangan') === 1024 &&
    pg.nilai('modeRender') === 'cepat');
  h = pg.terapkanPresetSimple('kamera', { autoKamera: false, prioritasWajah: false });
  cek('Grup Kamera (kontrol) -> autoKamera & prioritasWajah mati, hindari tetap on',
    h.ok && pg.nilai('autoKamera') === false && pg.nilai('prioritasWajah') === false &&
    pg.nilai('hindariPenghalang') === true);
  h = pg.terapkanPresetSimple('suara', { volMaster: 0.5, volMusik: 0.2 });
  cek('Grup Suara (kontrol) -> volume keseluruhan & musik berubah',
    pg.nilai('volMaster') === 0.5 && pg.nilai('volMusik') === 0.2);
  cek('preset simple tak dikenal ditolak',
    !pg.terapkanPresetSimple('kualitasVisual', 'ultra').ok &&
    !pg.terapkanPresetSimple('grup-aneh', 'low').ok);
  cek('definisi grup simple lengkap 5 kelompok',
    P.GRUP_SIMPLE.map(g => g.id).join(',') ===
    'kualitasAnimasi,kualitasVisual,kamera,suara,performa');
}

console.log('Advanced, validasi, listener, indikator custom/default');
{
  const s = storagePalsu();
  const pg = P.buatPengaturan({ storage: s });
  const kejadian = [];
  const lepas = pg.dengar(p => kejadian.push(p));
  let h = pg.atur('cineDof', 0.6);
  cek('atur advanced rentang', h.ok && h.berubah && pg.nilai('cineDof') === 0.6 &&
    pg.status('cineDof') === 'custom' && pg.status('cineGrain') === 'default');
  cek('listener menerima perubahan', kejadian.length === 1 &&
    kejadian[0].perubahan[0].id === 'cineDof' && kejadian[0].perubahan[0].lama === 0.25);
  h = pg.atur('cineDof', 0.6);
  cek('atur nilai sama = tidak berubah, listener diam',
    h.ok && !h.berubah && kejadian.length === 1);
  h = pg.atur('cineDof', 99);
  cek('rentang di luar batas dijepit ke max', h.ok && pg.nilai('cineDof') === 1 && h.dijepit);
  cek('pilihan tak dikenal ditolak', !pg.atur('cuaca', 'badai').ok &&
    pg.nilai('cuaca') === 'cerah');
  cek('tipe salah ditolak', !pg.atur('fisikOn', 'ya').ok && !pg.atur('cineDof', 'abc').ok);
  cek('id tak dikenal (termasuk kunci API) ditolak',
    !pg.atur('elKunci', 'sk-rahasia').ok && !pg.atur('apiKey', 'x').ok);
  h = pg.atur('panggung', 'warung-kopi');
  cek('ganti panggung perluReload', h.ok && h.perluReload === true);
  h = pg.atur('fps', '60');
  cek('pilihan angka dari panel (string) diterima sebagai angka',
    h.ok && pg.nilai('fps') === 60);
  lepas();
  pg.atur('cineDof', 0.3);
  cek('unsubscribe listener bekerja', kejadian.length === 4);
  cek('storage tidak mengandung kunci API',
    ![...s._m.values()].join(' ').includes('sk-rahasia'));
  const tersimpan = JSON.parse(s.getItem(P.KUNCI_STORAGE));
  cek('format simpan berversi, hanya nilai custom',
    tersimpan.versiPengaturan === P.VERSI_PENGATURAN &&
    tersimpan.nilai.cineDof === 0.3 && !('cineGrain' in tersimpan.nilai));
}

console.log('Reset kategori, reset semua, reload setelah reset');
{
  const s = storagePalsu({ 'maker.elevenlabs.setelan': '{"aktif":true}',
    'maker.elevenlabs.kunci': 'tersimpan-di-tempat-lain' });
  const pg = P.buatPengaturan({ storage: s });
  pg.atur('cineDof', 0.8); pg.atur('volMusik', 0.1); pg.atur('autoKamera', false);
  let h = pg.resetKategori('visual');
  cek('reset kategori visual saja', h.ok && pg.nilai('cineDof') === 0.25 &&
    pg.status('cineDof') === 'default' && pg.nilai('volMusik') === 0.1 &&
    pg.nilai('autoKamera') === false);
  cek('reset kategori tak dikenal ditolak', !pg.resetKategori('ngawur').ok);
  h = pg.resetSemua();
  cek('reset semua -> semua default', pg.daftar().every(r => r.status === 'default'));
  cek('reset tidak menyentuh storage ElevenLabs/naskah lain',
    s.getItem('maker.elevenlabs.setelan') === '{"aktif":true}' &&
    s.getItem('maker.elevenlabs.kunci') === 'tersimpan-di-tempat-lain');
  const pg2 = P.buatPengaturan({ storage: s }); // reload: instance baru, storage sama
  cek('reload setelah reset tetap default',
    pg2.daftar().every(r => r.status === 'default') &&
    pg2.semua().cineDof === 0.25);
  pg.atur('cuaca', 'hujan');
  const pg3 = P.buatPengaturan({ storage: s });
  cek('reload mempertahankan nilai custom tersimpan',
    pg3.nilai('cuaca') === 'hujan' && pg3.status('cuaca') === 'custom');
}

console.log('Migrasi versi lama + nilai rusak');
{
  const lama = JSON.stringify({ versi: 1, nilai: {
    cineDof: 5,              // di luar rentang -> dijepit 1
    volMusik: 'keras',       // tipe salah -> default
    cuaca: 'badai',          // pilihan tak dikenal -> default
    fisikOn: false,          // sah
    pengaturanHantu: 123,    // tak dikenal -> dibuang
    elKunci: 'sk-jangan',    // kredensial -> dibuang
    fps: 60 } });
  const s = storagePalsu({ [P.KUNCI_STORAGE]: lama });
  const pg = P.buatPengaturan({ storage: s });
  const lap = pg.muat();
  cek('migrasi v1: nilai sah dipertahankan', pg.nilai('fisikOn') === false &&
    pg.nilai('fps') === 60 && lap.dariVersi === 1);
  cek('migrasi: di luar rentang dijepit', pg.nilai('cineDof') === 1 &&
    lap.dijepit.includes('cineDof'));
  cek('migrasi: tipe salah & pilihan asing -> default',
    pg.nilai('volMusik') === 0.5 && pg.nilai('cuaca') === 'cerah' &&
    lap.keDefault.includes('volMusik') && lap.keDefault.includes('cuaca'));
  cek('migrasi: id tak dikenal & kunci API dibuang',
    lap.dibuang.includes('pengaturanHantu') && lap.dibuang.includes('elKunci') &&
    pg.nilai('elKunci') === undefined);
  pg.simpan();
  cek('setelah simpan ulang tidak ada sisa kunci API di storage',
    !s.getItem(P.KUNCI_STORAGE).includes('sk-jangan'));
  const rusak = P.buatPengaturan({ storage: storagePalsu(
    { [P.KUNCI_STORAGE]: '{bukan json' }) });
  cek('JSON rusak -> default semua, tidak melempar',
    rusak.daftar().every(r => r.status === 'default'));
  const datar = P.buatPengaturan({ storage: storagePalsu(
    { [P.KUNCI_STORAGE]: JSON.stringify({ cineGrain: 0.5 }) }) });
  cek('format datar tanpa versi (pra-v1) tetap termigrasi',
    datar.nilai('cineGrain') === 0.5);
}

console.log('Pencarian kata kunci');
{
  const pg = P.buatPengaturan({ storage: storagePalsu() });
  const ada = (teks, id) => pg.cari(teks).some(r => r.id === id);
  cek("cari 'hujan' -> cuaca & ambience", ada('hujan', 'cuaca'));
  cek("cari 'kamera' -> autoKamera, kecKamera, handheld",
    ada('kamera', 'autoKamera') && ada('kamera', 'kecKamera') &&
    ada('kamera', 'cineHandheld'));
  cek("cari 'tangan' -> intensitas gerakan & handheld",
    ada('tangan', 'cineGerak') && ada('tangan', 'cineHandheld'));
  cek("cari 'gerakan' -> cineGerak, kurva, kualitasAnimasi",
    ada('gerakan', 'cineGerak') && ada('gerakan', 'kurvaAwal') &&
    ada('gerakan', 'kualitasAnimasi'));
  cek("cari 'suara' -> volume & elevenlabs",
    ada('suara', 'volMaster') && ada('suara', 'elAktif'));
  cek("cari 'kualitas' -> kualitasAnimasi/Visual/Performa",
    ada('kualitas', 'kualitasAnimasi') && ada('kualitas', 'kualitasVisual') &&
    ada('kualitas', 'prioritasPerforma'));
  cek("cari 'FPS' (kapital) -> fps & prioritasPerforma",
    ada('FPS', 'fps') && ada('FPS', 'prioritasPerforma'));
  cek("cari dua kata 'volume musik' menyempit ke volMusik",
    ada('volume musik', 'volMusik') && !ada('volume musik', 'volSfx'));
  cek('cari kosong -> semua; cari ngawur -> kosong',
    pg.cari('').length === P.REGISTRY.length && pg.cari('zzzqqq').length === 0);
  cek('hasil cari membawa nilai + status saat ini',
    pg.cari('hujan').every(r => 'nilai' in r && 'status' in r));
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
