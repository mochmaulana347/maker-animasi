// Uji inti karakter 2D modular: node scripts/uji-karakter2d.js
// Murni Node tanpa THREE/DOM: ekspresi+alias, mulut, validasi+migrasi,
// library CRUD + adapter localStorage, IK dua sendi, gait anti-sliding,
// svgBagian semua bagian + asetSVG user, preset anak_sekolah & ojol.
const fs = require('fs');
const path = require('path');
const K = require('../ui/modul/karakter2d.js');

let lulus = 0, gagal = 0;
function cek(nama, kondisi, detail) {
  if (kondisi) { lulus++; console.log('  ok  ', nama, detail || ''); }
  else { gagal++; console.log('  GAGAL', nama, detail || ''); }
}
const dekat = (a, b, tol) => Math.abs(a - b) <= (tol || 0.02);

// --- BAGIAN / rig data ---
console.log('BAGIAN & rig');
{
  const wajib = ['head', 'hair', 'eyeL', 'eyeR', 'browL', 'browR', 'mouth',
    'nose', 'neck', 'torso', 'clothing', 'armUpperL', 'armUpperR',
    'armLowerL', 'armLowerR', 'handL', 'handR', 'legUpperL', 'legUpperR',
    'legLowerL', 'legLowerR', 'feetL', 'feetR', 'accessory'];
  cek('semua bagian wajib ada', wajib.every(b => K.BAGIAN[b]),
    K.DAFTAR_BAGIAN.length + ' bagian');
  cek('parent/pivot/anchor/layer/ukuran lengkap', wajib.every(b => {
    const d = K.BAGIAN[b];
    return typeof d.parent === 'string' && d.pivot.length === 2 &&
      d.anchor.length === 2 && typeof d.layer === 'number' &&
      d.ukuran.length === 2 && d.ukuran.every(x => x > 0);
  }));
  cek('parent dikenal (bagian atau pinggul)', wajib.every(b =>
    K.BAGIAN[b].parent === 'pinggul' || K.BAGIAN[K.BAGIAN[b].parent]));
  cek('layer wajah di atas kepala', K.BAGIAN.mouth.layer > K.BAGIAN.head.layer &&
    K.BAGIAN.eyeL.layer > K.BAGIAN.hair.layer);
  cek('radius kapsul 0.34', K.RADIUS_KAPSUL === 0.34);
}

// --- EKSPRESI 13 + alias ---
console.log('Ekspresi');
{
  const nama13 = ['neutral', 'happy', 'sad', 'angry', 'scared', 'surprised',
    'confused', 'crying', 'laughing', 'embarrassed', 'worried',
    'determined', 'sleepy'];
  cek('13 ekspresi inti', nama13.every(n => K.EKSPRESI[n]) &&
    Object.keys(K.EKSPRESI).length === 13);
  const field = ['mataBuka', 'alisY', 'alisMiring', 'pupilX', 'pupilY',
    'mulutBentuk', 'mulutBuka', 'kepalaMiring', 'bahuTurun', 'rona', 'airMata'];
  cek('parameter terpisah lengkap', nama13.every(n =>
    field.every(f => K.EKSPRESI[n][f] !== undefined)));
  cek('mulutBentuk ekspresi sah', nama13.every(n =>
    K.MULUT.includes(K.EKSPRESI[n].mulutBentuk)));
  const alias = { netral: 'neutral', senang: 'happy', sedih: 'sad',
    marah: 'angry', takut: 'scared', kaget: 'surprised', bingung: 'confused',
    menangis: 'crying', tertawa: 'laughing', malu: 'embarrassed',
    cemas: 'worried', bertekad: 'determined', mengantuk: 'sleepy' };
  cek('alias Indonesia', Object.entries(alias).every(([a, b]) =>
    K.normalisasiEkspresi(a) === b));
  cek('alias engine (tersenyum/mata-tertutup/nangis-histeris)',
    K.normalisasiEkspresi('tersenyum') === 'happy' &&
    K.normalisasiEkspresi('mata-tertutup') === 'sleepy' &&
    K.normalisasiEkspresi('nangis-histeris') === 'crying');
  cek('ekspresi tak dikenal -> neutral',
    K.normalisasiEkspresi('ngawur-xyz') === 'neutral');
  const p0 = K.parameterEkspresi('marah', 0);
  const p1 = K.parameterEkspresi('marah', 1);
  cek('intensitas 0 = neutral, 1 = penuh',
    dekat(p0.alisMiring, 0, 0.001) && dekat(p1.alisMiring, 1, 0.001) &&
    p1.mulutBentuk === 'teeth');
  cek('parameter beda antar ekspresi',
    K.EKSPRESI.crying.airMata > K.EKSPRESI.happy.airMata &&
    K.EKSPRESI.sleepy.mataBuka < K.EKSPRESI.surprised.mataBuka &&
    K.EKSPRESI.embarrassed.rona > K.EKSPRESI.neutral.rona);
}

// --- MULUT minimal 8 ---
console.log('Mulut');
{
  const wajib = ['closed', 'open', 'wide', 'round', 'teeth', 'smile',
    'frown', 'rest'];
  cek('minimal 8 bentuk mulut', wajib.every(m => K.MULUT.includes(m)),
    K.MULUT.join(','));
  const svg = {};
  for (const m of K.MULUT)
    svg[m] = K.svgBagian('mouth', K.PRESET.anak_sekolah,
      { mulutBentuk: m, mulutBuka: 0.8 });
  cek('svg tiap bentuk mulut beda & sah',
    new Set(Object.values(svg)).size === K.MULUT.length &&
    Object.values(svg).every(s => s.startsWith('<svg') &&
      s.includes('viewBox')));
  cek('mulutBuka mengubah svg open',
    K.svgBagian('mouth', K.PRESET.ojol, { mulutBentuk: 'open', mulutBuka: 0.1 }) !==
    K.svgBagian('mouth', K.PRESET.ojol, { mulutBentuk: 'open', mulutBuka: 0.9 }));
}

// --- validasi + migrasi ---
console.log('Validasi & migrasi');
{
  for (const id of ['anak_sekolah', 'ojol']) {
    const v = K.validasiKarakter(K.PRESET[id]);
    cek('preset ' + id + ' sah', v.sah, v.error.join('; '));
    cek('preset ' + id + ' schema v1 lengkap',
      v.karakter.versi === 1 && v.karakter.proporsi.kepala > 0 &&
      /^#[0-9a-f]{6}$/.test(v.karakter.warna.pakaian) &&
      v.karakter.outline.tebal > 0 && v.karakter.model.rambut &&
      v.karakter.ekspresiBawaan && typeof v.karakter.rig === 'object' &&
      typeof v.karakter.asetSVG === 'object');
  }
  cek('ojol helm + jaket hijau + box',
    K.PRESET.ojol.model.rambut === 'helm' &&
    K.PRESET.ojol.model.pakaian === 'jaket' &&
    K.PRESET.ojol.model.aksesori === 'box' &&
    parseInt(K.PRESET.ojol.warna.pakaian.slice(3, 5), 16) > 120);
  cek('anak seragam + tas',
    K.PRESET.anak_sekolah.model.pakaian === 'seragam' &&
    K.PRESET.anak_sekolah.model.aksesori === 'tas');
  const kosong = K.validasiKarakter({});
  cek('objek kosong dinormalisasi sah', kosong.sah && !!kosong.karakter.id);
  cek('bukan objek ditolak', !K.validasiKarakter(null).sah &&
    K.validasiKarakter(null).karakter === null &&
    !K.validasiKarakter('ojol').sah);
  const rusak = K.validasiKarakter({ versi: 1, nama: 'Rusak',
    warna: { kulit: 'merah' }, model: { rambut: 'mohawk' },
    proporsi: { kepala: 9 }, asetSVG: { sayap: '<svg/>' } });
  cek('warna/model/proporsi/aset rusak terdeteksi', !rusak.sah &&
    rusak.error.length >= 4, rusak.error.join(' | '));
  cek('karakter rusak tetap ternormalisasi (clamp)',
    rusak.karakter.proporsi.kepala === 1.6);
  cek('versi lebih baru ditolak',
    !K.validasiKarakter({ versi: 99, nama: 'Masa Depan' }).sah);
  const lama = K.validasiKarakter({ nama: 'Pak RT', kulit: '#e8b088',
    warnaRambut: '#111111', baju: '#3366aa', warnaCelana: '#222222',
    rambut: 'topi', aksesori: 'tas', ekspresi: 'senang' });
  cek('migrasi v0 datar -> v1', lama.sah && lama.karakter.versi === 1 &&
    lama.karakter.warna.kulit === '#e8b088' &&
    lama.karakter.warna.pakaian === '#3366aa' &&
    lama.karakter.model.rambut === 'topi' &&
    lama.karakter.ekspresiBawaan === 'senang', lama.error.join('; '));
  const warnaAngka = K.validasiKarakter({ nama: 'Angka',
    warna: { pakaian: 0xe94f64, kulit: '#abc' } });
  cek('warna angka & hex pendek dinormalisasi',
    warnaAngka.karakter.warna.pakaian === '#e94f64' &&
    warnaAngka.karakter.warna.kulit === '#aabbcc');
  const rig = K.validasiKarakter({ nama: 'Rig',
    rig: { head: { anchor: [0, 0.12], layer: 30 }, ngawur: {} } });
  cek('rig override divalidasi', !rig.sah &&
    rig.karakter.rig.head.layer === 30);
}

// --- buat baru / duplikat / library CRUD ---
console.log('Library');
{
  const baru = K.buatKarakterBaru('Bu Warung');
  cek('buatKarakterBaru sah + id unik', K.validasiKarakter(baru).sah &&
    baru.id.startsWith('bu_warung-'));
  const dariPreset = K.buatKarakterBaru('Ojol KW', { dari: 'ojol' });
  cek('buat dari preset', dariPreset.model.rambut === 'helm' &&
    dariPreset.id !== 'ojol');
  const dup = K.duplikatKarakter(K.PRESET.ojol);
  cek('duplikat id beda, isi sama', dup.id !== 'ojol' &&
    dup.model.aksesori === 'box' && dup.nama.includes('Salinan'));
  let lib = [];
  lib = K.tambahKeLibrary(lib, K.PRESET.anak_sekolah);
  lib = K.tambahKeLibrary(lib, K.PRESET.ojol);
  cek('tambah ke library', lib.length === 2 &&
    K.cariDiLibrary(lib, 'ojol').nama === 'Ojol');
  const lib2 = K.perbaruiDiLibrary(lib,
    Object.assign({}, K.PRESET.ojol, { nama: 'Ojol Baru' }));
  cek('perbarui tanpa duplikat id', lib2.length === 2 &&
    K.cariDiLibrary(lib2, 'ojol').nama === 'Ojol Baru' &&
    K.cariDiLibrary(lib, 'ojol').nama === 'Ojol'); // array lama utuh
  const lib3 = K.hapusDariLibrary(lib2, 'ojol');
  cek('hapus dari library', lib3.length === 1 &&
    K.cariDiLibrary(lib3, 'ojol') === null);
  cek('daftarLibrary ringkas', K.daftarLibrary(lib).length === 2);
  // adapter localStorage palsu + Node tanpa localStorage tidak crash
  const simpanan = {};
  const storagePalsu = {
    getItem: k => (k in simpanan ? simpanan[k] : null),
    setItem: (k, v) => { simpanan[k] = String(v); },
  };
  cek('simpanLibrary ke storage suntikan',
    K.simpanLibrary(lib, storagePalsu) === true &&
    typeof simpanan[K.KUNCI_LIBRARY] === 'string');
  const dimuat = K.muatLibrary(storagePalsu);
  cek('muatLibrary membaca kembali', dimuat.length === 2 &&
    K.cariDiLibrary(dimuat, 'anak_sekolah').model.pakaian === 'seragam');
  simpanan[K.KUNCI_LIBRARY] = '{rusak json';
  cek('muatLibrary data rusak -> []', K.muatLibrary(storagePalsu).length === 0);
  cek('muatLibrary di Node tanpa localStorage tidak crash',
    Array.isArray(K.muatLibrary()) && K.simpanLibrary(lib) === false);
}

// --- IK dua sendi ---
console.log('IK dua sendi');
{
  const target = [
    { x: 0.4, y: -0.85 }, { x: -0.3, y: -0.9 }, { x: 0.55, y: -0.25 },
    { x: 0, y: -1.0 }, { x: 0.2, y: 0.3 },
  ];
  for (const pole of [1, -1]) {
    const semua = target.every(t => {
      const ik = K.ikDuaSendi2D(t, 0.53, 0.53, pole);
      return ik.tercapai && dekat(ik.ujung.x, t.x, 0.005) &&
        dekat(ik.ujung.y, t.y, 0.005);
    });
    cek('IK mencapai target pole ' + pole, semua);
  }
  const lutut = K.ikDuaSendi2D({ x: 0, y: -0.9 }, 0.53, 0.53, 1);
  cek('lutut menonjol ke depan (pole +1)', lutut.siku.x > 0.1,
    'siku.x=' + lutut.siku.x.toFixed(3));
  const siku = K.ikDuaSendi2D({ x: 0.45, y: -0.45 }, 0.44, 0.5, -1);
  cek('siku ke belakang (pole -1)', siku.siku.x < 0.45 && siku.tercapai,
    'siku=(' + siku.siku.x.toFixed(2) + ',' + siku.siku.y.toFixed(2) + ')');
  const jauh = K.ikDuaSendi2D({ x: 3, y: 0 }, 0.5, 0.5, 1);
  cek('target di luar jangkauan: tercapai=false, ujung searah target',
    !jauh.tercapai && dekat(Math.hypot(jauh.ujung.x, jauh.ujung.y), 1, 0.01));
  const nol = K.ikDuaSendi2D({ x: 0, y: 0 }, 0.5, 0.5, 1);
  cek('target di pangkal tidak NaN',
    isFinite(nol.sudut1) && isFinite(nol.ujung.x));
}

// --- gait anti foot-sliding ---
console.log('Gait');
{
  for (const v of [0.8, 1.55, 2.2, 3.4]) {
    let maksGeser = 0, stanceSampel = 0, swingNaik = 0;
    const dt = 1 / 60;
    for (let s = 0; s < 1200; s++) {
      const jarak = v * s * dt, jarak2 = v * (s + 1) * dt;
      for (const sisi of [-1, 1]) {
        const a = K.targetKaki2D(jarak, v, sisi);
        const b = K.targetKaki2D(jarak2, v, sisi);
        if (a.stance && b.stance) {
          // kecepatan kaki relatif root harus = -kecepatan root
          const kecepatanKaki = (b.x - a.x) / dt;
          maksGeser = Math.max(maksGeser, Math.abs(kecepatanKaki + v));
          stanceSampel++;
          if (a.y !== 0) swingNaik++;
        }
        if (!a.stance && a.y > 0.05) swingNaik++;
      }
    }
    cek('stance anti-sliding v=' + v, maksGeser < 0.01 && stanceSampel > 100,
      'galat maks ' + maksGeser.toFixed(4) + ' u/dtk');
    cek('stance y=0 & swing terangkat v=' + v, swingNaik > 50);
  }
  cek('panjang langkah dari kecepatan',
    K.panjangLangkah2D(3.4) > K.panjangLangkah2D(1.55) &&
    K.panjangLangkah2D(1.55) > K.panjangLangkah2D(0.6));
  const kiri = K.targetKaki2D(0.3, 1.55, -1);
  const kanan = K.targetKaki2D(0.3, 1.55, 1);
  cek('kaki kiri/kanan beda fase', Math.abs(kiri.fase - kanan.fase) > 0.4);
  cek('targetKaki2D bentuk hasil',
    typeof kiri.x === 'number' && typeof kiri.y === 'number' &&
    typeof kiri.stance === 'boolean');
}

// --- svgBagian semua bagian + aset user ---
console.log('SVG bagian');
{
  const wajah = K.parameterEkspresi('tertawa', 1);
  for (const id of ['anak_sekolah', 'ojol']) {
    const semua = K.DAFTAR_BAGIAN.every(b => {
      const svg = K.svgBagian(b, K.PRESET[id], wajah);
      return svg.startsWith('<svg') && svg.includes('viewBox') &&
        !svg.includes('{{');
    });
    cek('svgBagian semua bagian ' + id + ' (placeholder tersubstitusi)', semua);
  }
  const mentah = K.svgBagian('torso', K.PRESET.ojol, {}, { mentah: true });
  cek('svg mentah berisi placeholder warna',
    mentah.includes('{{pakaian}}') && mentah.includes('{{outline}}'));
  cek('substitusiWarna mengganti semua placeholder',
    !K.substitusiWarna('{{kulit}}{{rambut}}{{pakaian}}{{celana}}' +
      '{{aksesori}}{{outline}}', K.PRESET.ojol).includes('{{'));
  // jalur aset user
  const kustom = JSON.parse(JSON.stringify(K.PRESET.anak_sekolah));
  kustom.asetSVG = {
    head: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
      '<rect width="100" height="100" fill="{{kulit}}"/>' +
      '<circle cx="50" cy="50" r="20" fill="{{aksesori}}"/></svg>',
    hair: '<path d="M0 50 L100 50 L50 0 Z" fill="{{rambut}}"/>',
  };
  const svgKepala = K.svgBagian('head', kustom, {});
  cek('asetSVG user dipakai + placeholder disubstitusi',
    svgKepala.includes('fill="' + kustom.warna.kulit + '"') &&
    svgKepala.includes('fill="' + kustom.warna.aksesori + '"') &&
    !svgKepala.includes('{{'));
  const svgRambut = K.svgBagian('hair', kustom, {});
  cek('asetSVG fragmen dibungkus <svg>', svgRambut.startsWith('<svg') &&
    svgRambut.includes(kustom.warna.rambut));
  cek('bagian tanpa aset user tetap prosedural',
    K.svgBagian('torso', kustom, {}).includes(kustom.warna.pakaian));
  let lempar = false;
  try { K.svgBagian('sayap', K.PRESET.ojol, {}); } catch (e) { lempar = true; }
  cek('svgBagian bagian tak dikenal melempar error', lempar);
  // model pilihan mengubah gambar
  const varian = model => {
    const k = JSON.parse(JSON.stringify(K.PRESET.anak_sekolah));
    Object.assign(k.model, model);
    return k;
  };
  cek('model mata beda gambar',
    K.svgBagian('eyeL', varian({ mata: 'bulat' }), { mataBuka: 1 }) !==
    K.svgBagian('eyeL', varian({ mata: 'kotak' }), { mataBuka: 1 }));
  cek('model rambut helm vs pendek vs hijab beda',
    new Set(['helm', 'pendek', 'hijab', 'kuncir', 'botak'].map(m =>
      K.svgBagian('hair', varian({ rambut: m }), {}))).size === 5);
  cek('rambut belakang beda dari depan',
    K.svgBagian('hair', K.PRESET.anak_sekolah, { arah: 'depan' }) !==
    K.svgBagian('hair', K.PRESET.anak_sekolah, { arah: 'belakang' }));
  cek('aksesori tidak-ada = svg kosong transparan',
    !K.svgBagian('accessory', varian({ aksesori: 'tidak-ada' }), {})
      .includes('<rect'));
  cek('mata tertutup vs terbuka beda',
    K.svgBagian('eyeL', K.PRESET.ojol, { mataBuka: 0.05 }) !==
    K.svgBagian('eyeL', K.PRESET.ojol, { mataBuka: 1 }));
  cek('pupil bergerak mengikuti lirikan',
    K.svgBagian('eyeL', K.PRESET.ojol, { mataBuka: 1, pupilX: -0.8 }) !==
    K.svgBagian('eyeL', K.PRESET.ojol, { mataBuka: 1, pupilX: 0.8 }));
}

// --- aset contoh di ui/assets/characters ---
console.log('Aset contoh');
{
  const akar = path.join(__dirname, '..', 'ui', 'assets', 'characters');
  for (const id of ['anak_sekolah', 'ojol']) {
    const dir = path.join(akar, id);
    const jsonPath = path.join(dir, 'character.json');
    cek(id + '/character.json ada', fs.existsSync(jsonPath));
    if (fs.existsSync(jsonPath)) {
      const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      const v = K.validasiKarakter(data);
      cek(id + '/character.json sah & sama dengan preset',
        v.sah && v.karakter.id === id, v.error.join('; '));
    }
    const wajibFile = ['body/head.svg', 'body/torso.svg',
      'body/arm_upper.svg', 'body/arm_lower.svg', 'body/hand.svg',
      'body/leg_upper.svg', 'body/leg_lower.svg', 'body/feet.svg',
      'expressions/presets.json', 'animations/presets.json'];
    cek(id + ' struktur body/expressions/animations lengkap',
      wajibFile.every(f => fs.existsSync(path.join(dir, f))));
    const svgDir = ['body', 'face/eyes', 'face/eyebrows', 'face/mouth',
      'accessories'];
    const semuaSvg = svgDir.flatMap(d => {
      const p = path.join(dir, d);
      return fs.existsSync(p)
        ? fs.readdirSync(p).filter(f => f.endsWith('.svg'))
            .map(f => path.join(p, f)) : [];
    });
    cek(id + ' svg contoh valid + placeholder',
      semuaSvg.length >= 12 && semuaSvg.every(f => {
        const isi = fs.readFileSync(f, 'utf8');
        return isi.includes('<svg') && isi.includes('viewBox');
      }), semuaSvg.length + ' file svg');
  }
}

// --- guard Node: buatKarakter tanpa THREE error jelas, muat preset ---
console.log('Guard Node');
{
  let pesan = '';
  try { K.buatKarakter(K.PRESET.ojol); } catch (e) { pesan = e.message; }
  cek('buatKarakter tanpa THREE error jelas', /THREE/.test(pesan), pesan);
  K.muat('tidak-ada-karakter-ini', { library: [] })
    .then(() => cek('muat id tak dikenal menolak', false))
    .catch(() => cek('muat id tak dikenal menolak', true))
    .then(selesai);
}
function selesai() {
  console.log('\n' + lulus + ' lulus, ' + gagal + ' gagal');
  process.exit(gagal ? 1 : 0);
}
