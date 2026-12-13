// Uji aset karakter 2D potongan gambar user:
// node scripts/uji-aset2d.js
// Preset asetGambar (pemuda-kuning + 6 warga), file PNG transparan per
// bagian di ui/assets/characters/<id>/parts/, kepala ekspresi, varian
// samping/belakang pemuda, registri properti gambar + slot, validasi
// asetGambar dataURL/path, dan naskah demo 13 valid.
const fs = require('fs');
const path = require('path');
const K = require('../ui/modul/karakter2d.js');

let lulus = 0, gagal = 0;
function cek(nama, kondisi, detail) {
  if (kondisi) { lulus++; console.log('  ok  ', nama, detail || ''); }
  else { gagal++; console.log('  GAGAL', nama, detail || ''); }
}
const akar = path.join(__dirname, '..');
const PRESET_ASET = ['pemuda-kuning', 'pak-rt-2d', 'ibu-kampung-2d',
  'kakek-kampung-2d', 'bapak-ronda-2d', 'ojol-2d', 'anak-kampung-2d'];
const BAGIAN_WAJIB = ['head', 'torso', 'armUpperL', 'armUpperR',
  'armLowerL', 'armLowerR', 'legUpperL', 'legUpperR', 'feetL', 'feetR'];

// PNG: signature + IHDR color type 6 (RGBA) / 4 (LA) = punya alpha
function pngTransparan(berkas) {
  const b = fs.readFileSync(berkas);
  if (b.length < 30 || b.toString('hex', 0, 8) !== '89504e470d0a1a0a')
    return false;
  const colorType = b[25];
  return colorType === 6 || colorType === 4;
}
function srcAda(src) {
  return src.startsWith('data:') ||
    fs.existsSync(path.join(akar, 'ui', src));
}

console.log('Preset aset gambar');
for (const id of PRESET_ASET) {
  const preset = K.PRESET[id];
  cek(id + ' ada di PRESET', !!preset);
  if (!preset) continue;
  const v = K.validasiKarakter(preset);
  cek(id + ' valid', v.sah, v.error.join('; '));
  cek(id + ' sembunyikanTanpaGambar', v.karakter.sembunyikanTanpaGambar);
  const bagian = v.karakter.asetGambar;
  cek(id + ' bagian wajib lengkap',
    BAGIAN_WAJIB.every(b => bagian[b] && bagian[b].src &&
      bagian[b].ukuran && bagian[b].pivot),
    Object.keys(bagian).length + ' bagian');
  const semuaSrc = [];
  for (const e of Object.values(bagian)) {
    semuaSrc.push(e.src);
    if (e.samping) semuaSrc.push(e.samping.src);
    if (e.belakang) semuaSrc.push(e.belakang.src);
  }
  for (const e of Object.values(v.karakter.asetGambarEkspresi))
    semuaSrc.push(e.src);
  cek(id + ' semua file potongan ada + PNG transparan',
    semuaSrc.every(s => srcAda(s) &&
      pngTransparan(path.join(akar, 'ui', s))),
    semuaSrc.length + ' file');
  const charJson = path.join(akar, 'ui', 'assets', 'characters', id,
    'character.json');
  cek(id + ' character.json cocok preset',
    fs.existsSync(charJson) &&
    JSON.parse(fs.readFileSync(charJson, 'utf8')).id === id);
  cek(id + ' thumbnail ada', srcAda(v.karakter.thumbnail));
}

console.log('Directional samping/belakang + stub leher + ekspresi');
{
  const p = K.PRESET['pemuda-kuning'];
  for (const id of PRESET_ASET) {
    const a = K.PRESET[id].asetGambar;
    cek(id + ' varian samping semua bagian wajib',
      BAGIAN_WAJIB.every(b => a[b].samping));
    cek(id + ' varian belakang semua bagian wajib',
      BAGIAN_WAJIB.every(b => a[b].belakang));
    // stub leher: dasar potongan kepala >=0,1 satuan di bawah pivot
    // leher (overlap kerah) di semua arah + kepala ekspresi, supaya
    // menengok/angguk/geleng tidak membuka celah
    const kepala = [a.head, a.head.samping, a.head.belakang,
      ...Object.values(K.PRESET[id].asetGambarEkspresi || {})];
    cek(id + ' stub leher kepala semua arah + ekspresi',
      kepala.every(e => e.ukuran[1] / 2 + e.pivot[1] >= 0.1),
      kepala.map(e => (e.ukuran[1] / 2 + e.pivot[1]).toFixed(3)).join(','));
  }
  for (const eks of ['senang', 'sedih', 'kaget', 'marah'])
    cek('kepala ekspresi ' + eks,
      !!K.pilihKepalaEkspresi(p, eks));
  cek('tertawa -> kepala senang',
    K.pilihKepalaEkspresi(p, 'tertawa').src.includes('happy'));
  cek('netral -> kepala bawaan (null)',
    K.pilihKepalaEkspresi(p, 'netral') === null);
  cek('pak-rt tertawa -> senang',
    K.pilihKepalaEkspresi(K.PRESET['pak-rt-2d'], 'tertawa')
      .src.includes('happy'));
  cek('ibu takut -> kaget',
    K.pilihKepalaEkspresi(K.PRESET['ibu-kampung-2d'], 'takut')
      .src.includes('surprised'));
  cek('kakek menangis -> sedih',
    K.pilihKepalaEkspresi(K.PRESET['kakek-kampung-2d'], 'menangis')
      .src.includes('sad'));
  cek('ojol kesal -> marah',
    K.pilihKepalaEkspresi(K.PRESET['ojol-2d'], 'kesal')
      .src.includes('angry'));
}

console.log('Validasi asetGambar');
{
  const dataUrl = 'data:image/png;base64,iVBORw0KGgo=';
  const v = K.validasiKarakter({
    nama: 'Uji', asetGambar: {
      head: dataUrl,
      torso: { src: 'assets/x.png', ukuran: [0.8, 0.9], pivot: [0, -0.4],
        samping: { src: 'assets/x-samping.png' } },
    },
    asetGambarEkspresi: { senang: { src: dataUrl } },
    sembunyikanTanpaGambar: true,
  });
  cek('dataURL + path + varian samping sah', v.sah, v.error.join('; '));
  cek('string src dinormalisasi objek', v.karakter.asetGambar.head.src === dataUrl);
  cek('ekspresi alias dinormalisasi happy',
    !!v.karakter.asetGambarEkspresi.happy);
  const rusak = K.validasiKarakter({
    nama: 'Uji', asetGambar: { sayap: { src: 'x.png' }, head: { ukuran: [1] } },
  });
  cek('bagian tak dikenal + entri tanpa src ditolak',
    !rusak.sah && rusak.error.length >= 2, rusak.error.join('; '));
  cek('id tanda hubung dipertahankan',
    K.validasiKarakter({ id: 'pemuda-kuning', nama: 'X' }).karakter.id ===
      'pemuda-kuning');
}

console.log('Properti gambar');
{
  global.THREE = {
    Group: class {}, Mesh: class {}, PlaneGeometry: class {},
    MeshLambertMaterial: class {}, MeshDepthMaterial: class {},
    CanvasTexture: class {}, Color: class {}, DoubleSide: 2,
    RGBADepthPacking: 1,
  };
  delete require.cache[require.resolve('../ui/modul/properti.js')];
  require('../ui/modul/properti.js');
  const P = global.Properti;
  const wajib = ['kentongan', 'senter', 'sapu', 'ember', 'teko', 'cangkir',
    'tas-pasar', 'payung', 'helm', 'topi', 'topi-ronda', 'helm-hijau',
    'tas', 'jas-hujan', 'sarung', 'peci'];
  cek('16 properti gambar terdaftar',
    wajib.every(n => P.GAMBAR[n] && P.DAFTAR.includes(n)),
    Object.keys(P.GAMBAR).length + ' properti');
  cek('file properti ada + PNG transparan',
    wajib.every(n => srcAda(P.GAMBAR[n].src) &&
      pngTransparan(path.join(akar, 'ui', P.GAMBAR[n].src))));
  cek('slot helm/topi/peci = kepala',
    ['helm', 'helm-hijau', 'topi', 'topi-ronda', 'peci']
      .every(n => P.SLOT[n] === 'kepala'));
  cek('slot jas-hujan torso, sarung pinggul, tas punggung',
    P.SLOT['jas-hujan'] === 'torso' && P.SLOT.sarung === 'pinggul' &&
    P.SLOT.tas === 'punggung');
  cek('slot kentongan/teko/payung = tangan',
    ['kentongan', 'teko', 'payung', 'sapu']
      .every(n => P.SLOT[n] === 'tangan'));
  global.window = global;
  require('../ui/modul/gesture.js');
  cek('nama properti dikenal validator (Gesture.PROPERTI)',
    wajib.every(n => global.Gesture.PROPERTI.includes(n)));
}

console.log('Naskah demo');
{
  const demo = JSON.parse(fs.readFileSync(
    path.join(akar, 'contoh', '13-warga-aset-2d.json'), 'utf8'));
  cek('demo gaya 2d + semua preset aset dipakai',
    demo.gayaKarakter === '2d' &&
    PRESET_ASET.every(id =>
      demo.pemeran.some(p => p.karakter2d === id)));
}

console.log('\n' + lulus + ' lulus, ' + gagal + ' gagal');
process.exit(gagal ? 1 : 0);
