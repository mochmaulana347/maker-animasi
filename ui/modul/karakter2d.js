/*
 * Karakter2D — inti sistem karakter 2D modular hybrid Maker Animasi.
 *
 * Karakter 2D (bagian-bagian SVG yang dirasterisasi jadi texture plane)
 * hidup di dunia 3D Three.js r128: rig hierarki pinggul>torso>leher>
 * kepala>wajah, bahu>siku>tangan, pangkal>lutut>kaki; animasi prosedural
 * (gait anti foot-sliding dari jarak tempuh, IK dua sendi, gesture dengan
 * antisipasi/follow-through, ekspresi blend + kedip + eye tracking +
 * lip-sync); mode directional (depan/samping/belakang halus, flip,
 * kompres x, wajah geser) atau billboard (selalu menghadap kamera).
 *
 * Lapisan data murni (BAGIAN, EKSPRESI, MULUT, PRESET, validasi, library,
 * IK, gait, svgBagian) TIDAK butuh THREE/DOM sehingga bisa diuji di Node:
 *   const Karakter2D = require('./ui/modul/karakter2d.js');
 * Di browser: <script src="modul/karakter2d.js"></script> -> window.Karakter2D
 * (THREE hanya wajib saat buatKarakter/muat dipanggil).
 *
 * Schema character.json versi 1:
 *   { versi:1, id, nama,
 *     proporsi:{kepala,lebarBadan,panjangLengan,panjangKaki},
 *     warna:{kulit,rambut,pakaian,celana,aksesori,outline},
 *     outline:{tebal,warna},
 *     model:{mata,alis,mulut,rambut,aksesori,pakaian,celana},
 *     ekspresiBawaan, rig:{<bagian>:{anchor:[x,y],layer}},
 *     asetSVG:{<bagian>: "<svg ...>...{{kulit}}...</svg>"},
 *     asetGambar:{<bagian>: {src, ukuran:[w,h], pivot:[x,y], anchor:[x,y],
 *                   samping:{...}, belakang:{...}} | "path/dataURL"},
 *     asetGambarEkspresi:{happy:{src,ukuran,pivot}, sad:..., ...},
 *     sembunyikanTanpaGambar: true }
 * asetGambar adalah jalur aset foto/potongan user: PNG transparan per
 * bagian (path relatif ui/ atau dataURL), ukuran/pivot plane dalam satuan
 * rig, anchor sendi opsional, varian samping/belakang untuk directional,
 * dan kepala ekspresi terpisah (asetGambarEkspresi) yang menggantikan
 * texture head mengikuti ekspresi. Preset aset potongan sheet user:
 * pemuda-kuning (depan/samping/belakang + 4 ekspresi), pak-rt-2d,
 * ibu-kampung-2d, kakek-kampung-2d, bapak-ronda-2d, ojol-2d,
 * anak-kampung-2d (dibangkitkan scripts/potong-aset2d.py).
 * asetSVG adalah jalur aset user: SVG per bagian dengan placeholder warna
 * {{kulit}} {{rambut}} {{pakaian}} {{celana}} {{aksesori}} {{outline}}
 * yang disubstitusi dari warna karakter. Contoh struktur aset:
 * ui/assets/characters/<id>/ (character.json, body/, face/, accessories/).
 *
 * API karakter kompatibel Stickman/Blokman: grup/group, setAnimasi(nama),
 * setKeadaan(obj), setEkspresi(nama,intensitas,lirikan), setProperti(nama),
 * mainkan, jalanKe(x,z), berhenti(), update(dt), daftarAnimasi(),
 * kontakKiri/kontakKanan, radiusKapsul. Tambahan: setKarakter(data),
 * setKamera(posisiKamera), setMode('directional'|'billboard'), bobot
 * (state machine), dispose().
 *
 * Pakai:
 *   const k = await Karakter2D.muat('ojol', { tinggi: 2.6 });
 *   scene.add(k.grup); k.setKamera(camera); k.update(dt);
 */
(function (global) {
  'use strict';

  // ================= util murni =================
  const jepit = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const halus = t => { t = jepit(t, 0, 1); return t * t * (3 - 2 * t); };
  const damp = (kini, target, laju, dt) =>
    kini + (target - kini) * (1 - Math.exp(-laju * dt));
  const salin = o => JSON.parse(JSON.stringify(o));
  const angka = (v, bawaan) =>
    (typeof v === 'number' && isFinite(v)) ? v : bawaan;
  function hashTeks(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36) + ':' + s.length;
  }
  function slug(teks) {
    return String(teks || 'karakter').toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_').replace(/^[_-]+|[_-]+$/g, '') || 'karakter';
  }

  const VERSI_SCHEMA = 1;
  const KUNCI_LIBRARY = 'maker.karakter2d.library.v1';
  const RADIUS_KAPSUL = 0.34;

  // ================= BAGIAN: definisi rig 2D =================
  // parent  : sendi induk ('pinggul' = akar rig)
  // pivot   : posisi sendi relatif pusat plane (satuan dunia, y ke atas);
  //           geometry digeser -pivot supaya sendi tepat di titik asal grup
  // anchor  : posisi sendi bagian ini relatif sendi induk (proporsi = 1)
  // layer   : urutan gambar (renderOrder + offset z kecil)
  // ukuran  : lebar x tinggi plane (satuan dunia)
  const BAGIAN = {
    accessory:  { parent: 'torso',     pivot: [0, -0.40],     anchor: [0, 0.02],       layer: 4,  ukuran: [0.88, 0.94] },
    armUpperR:  { parent: 'torso',     pivot: [0, 0.20],      anchor: [-0.34, 0.68],   layer: 6.5,  ukuran: [0.24, 0.52] },
    armLowerR:  { parent: 'armUpperR', pivot: [0, 0.18],      anchor: [0, -0.44],      layer: 6,  ukuran: [0.20, 0.48] },
    handR:      { parent: 'armLowerR', pivot: [0, 0.10],      anchor: [0, -0.40],      layer: 7,  ukuran: [0.22, 0.26] },
    legUpperR:  { parent: 'pinggul',   pivot: [0, 0.24],      anchor: [-0.16, -0.02],  layer: 7.5,  ukuran: [0.30, 0.60] },
    legLowerR:  { parent: 'legUpperR', pivot: [0, 0.23],      anchor: [0, -0.53],      layer: 7,  ukuran: [0.24, 0.58] },
    feetR:      { parent: 'legLowerR', pivot: [-0.03, 0.06],  anchor: [0, -0.53],      layer: 8,  ukuran: [0.30, 0.20] },
    legUpperL:  { parent: 'pinggul',   pivot: [0, 0.24],      anchor: [0.16, -0.02],   layer: 8.5,  ukuran: [0.30, 0.60] },
    legLowerL:  { parent: 'legUpperL', pivot: [0, 0.23],      anchor: [0, -0.53],      layer: 8,  ukuran: [0.24, 0.58] },
    feetL:      { parent: 'legLowerL', pivot: [-0.03, 0.06],  anchor: [0, -0.53],      layer: 9,  ukuran: [0.30, 0.20] },
    torso:      { parent: 'pinggul',   pivot: [0, -0.38],     anchor: [0, 0.02],       layer: 10, ukuran: [0.78, 0.86] },
    clothing:   { parent: 'torso',     pivot: [0, -0.38],     anchor: [0, 0],          layer: 11, ukuran: [0.78, 0.86] },
    armUpperL:  { parent: 'torso',     pivot: [0, 0.20],      anchor: [0.34, 0.68],    layer: 12.5, ukuran: [0.24, 0.52] },
    armLowerL:  { parent: 'armUpperL', pivot: [0, 0.18],      anchor: [0, -0.44],      layer: 12, ukuran: [0.20, 0.48] },
    handL:      { parent: 'armLowerL', pivot: [0, 0.10],      anchor: [0, -0.40],      layer: 13, ukuran: [0.22, 0.26] },
    neck:       { parent: 'torso',     pivot: [0, -0.06],     anchor: [0, 0.74],       layer: 14, ukuran: [0.20, 0.22] },
    head:       { parent: 'neck',      pivot: [0, -0.27],     anchor: [0, 0.10],       layer: 20, ukuran: [0.62, 0.62] },
    hair:       { parent: 'head',      pivot: [0, -0.27],     anchor: [0, 0],          layer: 21, ukuran: [0.68, 0.68] },
    nose:       { parent: 'head',      pivot: [0, 0],         anchor: [0, 0.22],       layer: 22, ukuran: [0.44, 0.30] },
    eyeL:       { parent: 'head',      pivot: [0, 0],         anchor: [0.135, 0.33],   layer: 23, ukuran: [0.16, 0.20] },
    eyeR:       { parent: 'head',      pivot: [0, 0],         anchor: [-0.135, 0.33],  layer: 23, ukuran: [0.16, 0.20] },
    browL:      { parent: 'head',      pivot: [0, 0],         anchor: [0.135, 0.475],  layer: 24, ukuran: [0.18, 0.07] },
    browR:      { parent: 'head',      pivot: [0, 0],         anchor: [-0.135, 0.475], layer: 24, ukuran: [0.18, 0.07] },
    mouth:      { parent: 'head',      pivot: [0, 0],         anchor: [0, 0.13],       layer: 25, ukuran: [0.26, 0.18] },
  };
  const DAFTAR_BAGIAN = Object.keys(BAGIAN);
  const BAGIAN_WAJAH = ['eyeL', 'eyeR', 'browL', 'browR', 'mouth', 'nose'];

  // dimensi skeleton dasar (proporsi 1); pinggulY menyesuaikan panjangKaki
  const DIM = {
    pinggulY: 1.24, paha: 0.53, betis: 0.53, pergelanganY: 0.16,
    lenganAtas: 0.44, lenganBawah: 0.40, bahuX: 0.34, bahuYRel: 0.68,
    torsoYRel: 0.02, leherYRel: 0.74, kepalaYRel: 0.10,
  };

  // ================= EKSPRESI (13) + alias =================
  // Parameter terpisah per ekspresi; di-blend halus antar ekspresi.
  // mataBuka 0..1.3, alisY +naik, alisMiring +ujung dalam turun (marah)
  // -ujung dalam naik (sedih), pupilX/Y -1..1 (Y + = melihat ke bawah),
  // mulutBentuk kunci MULUT, mulutBuka 0..1, kepalaMiring rad,
  // bahuTurun 0..1 (negatif = bahu terangkat), rona/airMata 0..1.
  const EKSPRESI = {
    neutral:     { mataBuka: 1.00, alisY: 0.00, alisMiring: 0.00, pupilX: 0.00, pupilY: 0.00, mulutBentuk: 'rest',   mulutBuka: 0.00, kepalaMiring: 0.00, bahuTurun: 0.00, rona: 0.00, airMata: 0.00 },
    happy:       { mataBuka: 0.82, alisY: 0.25, alisMiring: -0.10, pupilX: 0.00, pupilY: -0.05, mulutBentuk: 'smile', mulutBuka: 0.25, kepalaMiring: 0.04, bahuTurun: 0.00, rona: 0.35, airMata: 0.00 },
    sad:         { mataBuka: 0.68, alisY: 0.30, alisMiring: -0.80, pupilX: 0.00, pupilY: 0.35, mulutBentuk: 'frown', mulutBuka: 0.05, kepalaMiring: 0.10, bahuTurun: 0.55, rona: 0.10, airMata: 0.35 },
    angry:       { mataBuka: 0.78, alisY: -0.35, alisMiring: 1.00, pupilX: 0.00, pupilY: -0.10, mulutBentuk: 'teeth', mulutBuka: 0.30, kepalaMiring: -0.03, bahuTurun: -0.20, rona: 0.40, airMata: 0.00 },
    scared:      { mataBuka: 1.25, alisY: 0.85, alisMiring: -0.55, pupilX: 0.30, pupilY: -0.10, mulutBentuk: 'small', mulutBuka: 0.45, kepalaMiring: -0.06, bahuTurun: 0.70, rona: 0.00, airMata: 0.15 },
    surprised:   { mataBuka: 1.30, alisY: 1.00, alisMiring: -0.15, pupilX: 0.00, pupilY: -0.15, mulutBentuk: 'round', mulutBuka: 0.80, kepalaMiring: -0.05, bahuTurun: 0.30, rona: 0.10, airMata: 0.00 },
    confused:    { mataBuka: 0.90, alisY: 0.45, alisMiring: -0.35, pupilX: 0.50, pupilY: -0.25, mulutBentuk: 'small', mulutBuka: 0.15, kepalaMiring: 0.16, bahuTurun: 0.25, rona: 0.05, airMata: 0.00 },
    crying:      { mataBuka: 0.38, alisY: 0.35, alisMiring: -1.00, pupilX: 0.00, pupilY: 0.45, mulutBentuk: 'open',  mulutBuka: 0.55, kepalaMiring: 0.14, bahuTurun: 0.80, rona: 0.45, airMata: 1.00 },
    laughing:    { mataBuka: 0.22, alisY: 0.40, alisMiring: -0.20, pupilX: 0.00, pupilY: 0.00, mulutBentuk: 'wide',  mulutBuka: 0.95, kepalaMiring: -0.08, bahuTurun: 0.10, rona: 0.65, airMata: 0.25 },
    embarrassed: { mataBuka: 0.60, alisY: 0.30, alisMiring: -0.50, pupilX: 0.40, pupilY: 0.55, mulutBentuk: 'small', mulutBuka: 0.10, kepalaMiring: 0.12, bahuTurun: 0.60, rona: 1.00, airMata: 0.00 },
    worried:     { mataBuka: 0.80, alisY: 0.55, alisMiring: -0.75, pupilX: 0.35, pupilY: 0.10, mulutBentuk: 'frown', mulutBuka: 0.12, kepalaMiring: 0.08, bahuTurun: 0.65, rona: 0.10, airMata: 0.20 },
    determined:  { mataBuka: 0.85, alisY: -0.20, alisMiring: 0.65, pupilX: 0.00, pupilY: -0.05, mulutBentuk: 'closed', mulutBuka: 0.05, kepalaMiring: -0.04, bahuTurun: -0.35, rona: 0.15, airMata: 0.00 },
    sleepy:      { mataBuka: 0.16, alisY: -0.15, alisMiring: -0.20, pupilX: 0.00, pupilY: 0.50, mulutBentuk: 'round', mulutBuka: 0.40, kepalaMiring: 0.18, bahuTurun: 0.75, rona: 0.05, airMata: 0.00 },
  };
  // alias Indonesia + nama ekspresi engine (gesture.js) -> 13 ekspresi inti
  const ALIAS_EKSPRESI = {
    netral: 'neutral', datar: 'neutral', biasa: 'neutral',
    senang: 'happy', senyum: 'happy', tersenyum: 'happy', bahagia: 'happy',
    'senyum-malu': 'embarrassed', lega: 'happy', bangga: 'happy',
    'terima-kasih': 'happy', berharap: 'happy', terharu: 'happy',
    sedih: 'sad', pasrah: 'sad', lelah: 'sleepy', mager: 'sleepy',
    marah: 'angry', kesal: 'angry', jengkel: 'angry', cemburu: 'angry',
    jijik: 'angry', sinis: 'angry', skeptis: 'confused', curiga: 'confused',
    takut: 'scared', panik: 'scared', 'takut-banget': 'scared',
    'takut-parah': 'scared', shock: 'scared', 'deg-degan': 'worried',
    kaget: 'surprised', terkejut: 'surprised', 'terkejut-ringan': 'surprised',
    'terkejut-berat': 'surprised', heran: 'surprised', teriak: 'surprised',
    bingung: 'confused', pusing: 'confused',
    menangis: 'crying', nangis: 'crying', 'nangis-histeris': 'crying',
    'nangis-banget': 'crying', sakit: 'crying', kesakitan: 'crying',
    meringis: 'crying', muntah: 'crying', pingsan: 'sleepy', mati: 'sleepy',
    tertawa: 'laughing', kekeh: 'laughing', menyeringai: 'laughing',
    'senyum-lebar': 'laughing',
    malu: 'embarrassed', 'malu-banget': 'embarrassed', canggung: 'embarrassed',
    sungkan: 'embarrassed', 'senyum-sombong': 'happy', sombong: 'happy',
    dingin: 'neutral', menunjuk: 'happy', mengangguk: 'happy',
    menggeleng: 'sad', 'mata-tertutup': 'sleepy',
    cemas: 'worried', khawatir: 'worried',
    bertekad: 'determined', semangat: 'determined', fokus: 'determined',
    mengantuk: 'sleepy', ngantuk: 'sleepy', tidur: 'sleepy',
  };
  function normalisasiEkspresi(nama) {
    const n = String(nama || 'neutral').toLowerCase().trim();
    if (EKSPRESI[n]) return n;
    return ALIAS_EKSPRESI[n] || 'neutral';
  }
  // parameter ekspresi pada intensitas 0..1 (0 = neutral penuh)
  function parameterEkspresi(nama, intensitas) {
    const kunci = normalisasiEkspresi(nama);
    const i = intensitas == null ? 1 : jepit(intensitas, 0, 1);
    const dasar = EKSPRESI.neutral, target = EKSPRESI[kunci];
    const hasil = { nama: kunci };
    for (const k of Object.keys(dasar)) {
      hasil[k] = typeof dasar[k] === 'number'
        ? dasar[k] + (target[k] - dasar[k]) * i
        : (i >= 0.3 ? target[k] : dasar[k]);
    }
    return hasil;
  }

  // Kepala ekspresi dari potongan user: ekspresi persis, atau kerabat
  // terdekat yang tersedia (tertawa->senang, menangis->sedih, dst).
  // neutral/tidak ada -> null (kepala bawaan badan dipakai).
  const CADANGAN_KEPALA = { laughing: 'happy', crying: 'sad',
    worried: 'sad', scared: 'surprised', embarrassed: 'happy',
    determined: 'angry', confused: 'surprised', sleepy: 'sad' };
  function pilihKepalaEkspresi(data, namaEkspresi) {
    const peta = data && data.asetGambarEkspresi;
    if (!peta) return null;
    const kunci = normalisasiEkspresi(namaEkspresi);
    if (peta[kunci]) return peta[kunci];
    const cadangan = CADANGAN_KEPALA[kunci];
    return (cadangan && peta[cadangan]) || null;
  }

  // ================= MULUT (9 bentuk) + model pilihan =================
  const MULUT = ['closed', 'open', 'wide', 'round', 'teeth',
    'smile', 'frown', 'rest', 'small'];
  const MODEL = {
    mata: ['bulat', 'oval', 'sipit', 'kotak'],
    alis: ['lengkung', 'lurus', 'tebal', 'tipis'],
    mulut: ['standar', 'kecil', 'lebar'],
    rambut: ['pendek', 'panjang', 'kuncir', 'botak', 'helm', 'topi', 'hijab'],
    aksesori: ['tidak-ada', 'tas', 'ransel', 'box'],
    pakaian: ['kaos', 'seragam', 'jaket', 'kemeja'],
    celana: ['panjang', 'pendek', 'rok'],
  };

  // ================= PRESET bawaan =================
  const PRESET = {
    anak_sekolah: {
      versi: 1, id: 'anak_sekolah', nama: 'Anak Sekolah',
      proporsi: { kepala: 1.12, lebarBadan: 0.92, panjangLengan: 0.92, panjangKaki: 0.9 },
      warna: { kulit: '#f2c79b', rambut: '#2b2118', pakaian: '#f7f7f2',
        celana: '#b03030', aksesori: '#c0392b', outline: '#26221f' },
      outline: { tebal: 3.2, warna: '#26221f' },
      model: { mata: 'bulat', alis: 'lengkung', mulut: 'standar',
        rambut: 'pendek', aksesori: 'tas', pakaian: 'seragam', celana: 'pendek' },
      ekspresiBawaan: 'senang', rig: {}, asetSVG: {},
    },
    ojol: {
      versi: 1, id: 'ojol', nama: 'Ojol',
      proporsi: { kepala: 1.0, lebarBadan: 1.05, panjangLengan: 1.0, panjangKaki: 1.02 },
      warna: { kulit: '#c98d5f', rambut: '#1d1712', pakaian: '#00aa13',
        celana: '#2e3138', aksesori: '#008f10', outline: '#1e2420' },
      outline: { tebal: 3.2, warna: '#1e2420' },
      model: { mata: 'oval', alis: 'tebal', mulut: 'standar',
        rambut: 'helm', aksesori: 'box', pakaian: 'jaket', celana: 'panjang' },
      ekspresiBawaan: 'netral', rig: {}, asetSVG: {},
    },
    /* MULAI PRESET ASET GAMBAR (dibangkitkan scripts/potong-aset2d.py) */
    "pak-rt-2d": {"versi": 1, "id": "pak-rt-2d", "nama": "Pak RT (aset 2D)", "proporsi": {"kepala": 1, "lebarBadan": 1, "panjangLengan": 1, "panjangKaki": 1.044}, "warna": {"kulit": "#d99a68", "rambut": "#1d1712", "pakaian": "#8a5a2b", "celana": "#2e2620", "aksesori": "#1d1712", "outline": "#241a12"}, "outline": {"tebal": 3.2, "warna": "#241a12"}, "model": {"mata": "oval", "alis": "lengkung", "mulut": "kecil", "aksesori": "tidak-ada", "rambut": "pendek", "pakaian": "kemeja", "celana": "panjang"}, "ekspresiBawaan": "netral", "rig": {"neck": {"anchor": [0, 0.878]}, "head": {"anchor": [0, 0]}, "armLowerR": {"anchor": [0, -0.297]}, "handR": {"anchor": [0, -0.382]}, "armLowerL": {"anchor": [0, -0.297]}, "handL": {"anchor": [0, -0.382]}, "legLowerR": {"anchor": [0, -0.563]}, "feetR": {"anchor": [0, -0.523]}, "legLowerL": {"anchor": [0, -0.563]}, "feetL": {"anchor": [0, -0.523]}, "mouth": {"anchor": [0, 0.142], "ukuran": [0.17, 0.11]}}, "asetSVG": {}, "asetGambar": {"head": {"src": "assets/characters/pak-rt-2d/parts/head.png", "ukuran": [0.453, 0.631], "pivot": [0.0, -0.18], "belakang": {"src": "assets/characters/pak-rt-2d/parts/belakang-head.png", "ukuran": [0.435, 0.629], "pivot": [0.0, -0.181]}, "samping": {"src": "assets/characters/pak-rt-2d/parts/samping-head.png", "ukuran": [0.43, 0.629], "pivot": [-0.056, -0.181]}}, "armUpperR": {"src": "assets/characters/pak-rt-2d/parts/armUpperR.png", "ukuran": [0.402, 0.423], "pivot": [0.006, 0.126], "anchor": [-0.229, 0.744], "belakang": {"src": "assets/characters/pak-rt-2d/parts/belakang-armUpperR.png", "ukuran": [0.281, 0.472], "pivot": [-0.014, 0.15], "anchor": [-0.334, 0.65]}, "samping": {"src": "assets/characters/pak-rt-2d/parts/samping-armUpperR.png", "ukuran": [0.166, 0.676], "pivot": [0.021, 0.252], "anchor": [-0.035, 0.797]}}, "armLowerR": {"src": "assets/characters/pak-rt-2d/parts/armLowerR.png", "ukuran": [0.228, 0.611], "pivot": [-0.016, 0.238], "belakang": {"src": "assets/characters/pak-rt-2d/parts/belakang-armLowerR.png", "ukuran": [0.188, 0.627], "pivot": [-0.024, 0.247]}, "samping": {"src": "assets/characters/pak-rt-2d/parts/samping-armLowerR.png", "ukuran": [0.121, 0.623], "pivot": [0.021, 0.244]}}, "armUpperL": {"src": "assets/characters/pak-rt-2d/parts/armUpperL.png", "ukuran": [0.402, 0.423], "pivot": [-0.009, 0.126], "anchor": [0.226, 0.744], "belakang": {"src": "assets/characters/pak-rt-2d/parts/belakang-armUpperL.png", "ukuran": [0.281, 0.472], "pivot": [0.012, 0.15], "anchor": [0.332, 0.65]}, "samping": {"src": "assets/characters/pak-rt-2d/parts/samping-armUpperL.png", "ukuran": [0.166, 0.676], "pivot": [0.021, 0.252], "anchor": [0.035, 0.797]}}, "armLowerL": {"src": "assets/characters/pak-rt-2d/parts/armLowerL.png", "ukuran": [0.228, 0.611], "pivot": [0.014, 0.238], "belakang": {"src": "assets/characters/pak-rt-2d/parts/belakang-armLowerL.png", "ukuran": [0.188, 0.627], "pivot": [0.022, 0.247]}, "samping": {"src": "assets/characters/pak-rt-2d/parts/samping-armLowerL.png", "ukuran": [0.121, 0.623], "pivot": [0.021, 0.244]}}, "torso": {"src": "assets/characters/pak-rt-2d/parts/torso.png", "ukuran": [0.843, 0.991], "pivot": [0.0, -0.441], "belakang": {"src": "assets/characters/pak-rt-2d/parts/belakang-torso.png", "ukuran": [0.848, 1.083], "pivot": [0.0, -0.395]}, "samping": {"src": "assets/characters/pak-rt-2d/parts/samping-torso.png", "ukuran": [0.53, 1.088], "pivot": [-0.0, -0.395]}}, "legUpperR": {"src": "assets/characters/pak-rt-2d/parts/legUpperR.png", "ukuran": [0.306, 0.655], "pivot": [0.0, 0.314], "anchor": [-0.158, 0.0], "belakang": {"src": "assets/characters/pak-rt-2d/parts/belakang-legUpperR.png", "ukuran": [0.313, 0.576], "pivot": [0.0, 0.357], "anchor": [-0.158, 0.0]}, "samping": {"src": "assets/characters/pak-rt-2d/parts/samping-legUpperR.png", "ukuran": [0.383, 0.605], "pivot": [-0.03, 0.342], "anchor": [-0.04, 0.0]}}, "legLowerR": {"src": "assets/characters/pak-rt-2d/parts/legLowerR.png", "ukuran": [0.252, 0.615], "pivot": [0.0, 0.242], "belakang": {"src": "assets/characters/pak-rt-2d/parts/belakang-legLowerR.png", "ukuran": [0.26, 0.617], "pivot": [0.0, 0.24]}, "samping": {"src": "assets/characters/pak-rt-2d/parts/samping-legLowerR.png", "ukuran": [0.296, 0.617], "pivot": [0.014, 0.241]}}, "feetR": {"src": "assets/characters/pak-rt-2d/parts/feetR.png", "ukuran": [0.262, 0.269], "pivot": [0.123, 0.067], "belakang": {"src": "assets/characters/pak-rt-2d/parts/belakang-feetR.png", "ukuran": [0.26, 0.269], "pivot": [0.061, 0.066]}, "samping": {"src": "assets/characters/pak-rt-2d/parts/samping-feetR.png", "ukuran": [0.455, 0.268], "pivot": [-0.078, 0.067]}}, "legUpperL": {"src": "assets/characters/pak-rt-2d/parts/legUpperL.png", "ukuran": [0.302, 0.655], "pivot": [0.0, 0.314], "anchor": [0.156, 0.0], "belakang": {"src": "assets/characters/pak-rt-2d/parts/belakang-legUpperL.png", "ukuran": [0.31, 0.576], "pivot": [0.0, 0.357], "anchor": [0.157, 0.0]}, "samping": {"src": "assets/characters/pak-rt-2d/parts/samping-legUpperL.png", "ukuran": [0.383, 0.605], "pivot": [-0.03, 0.342], "anchor": [0.04, 0.0]}}, "legLowerL": {"src": "assets/characters/pak-rt-2d/parts/legLowerL.png", "ukuran": [0.249, 0.615], "pivot": [0.0, 0.242], "belakang": {"src": "assets/characters/pak-rt-2d/parts/belakang-legLowerL.png", "ukuran": [0.26, 0.617], "pivot": [0.0, 0.24]}, "samping": {"src": "assets/characters/pak-rt-2d/parts/samping-legLowerL.png", "ukuran": [0.296, 0.617], "pivot": [0.014, 0.241]}}, "feetL": {"src": "assets/characters/pak-rt-2d/parts/feetL.png", "ukuran": [0.262, 0.269], "pivot": [-0.121, 0.067], "belakang": {"src": "assets/characters/pak-rt-2d/parts/belakang-feetL.png", "ukuran": [0.26, 0.269], "pivot": [-0.063, 0.066]}, "samping": {"src": "assets/characters/pak-rt-2d/parts/samping-feetL.png", "ukuran": [0.455, 0.268], "pivot": [-0.078, 0.067]}}}, "sembunyikanTanpaGambar": true, "thumbnail": "assets/characters/pak-rt-2d/thumbnail.png", "asetGambarEkspresi": {"happy": {"src": "assets/characters/pak-rt-2d/parts/head-happy.png", "ukuran": [0.405, 0.63], "pivot": [0.0, -0.181]}}},
    "ibu-kampung-2d": {"versi": 1, "id": "ibu-kampung-2d", "nama": "Ibu Kampung (aset 2D)", "proporsi": {"kepala": 1, "lebarBadan": 1, "panjangLengan": 1, "panjangKaki": 1.044}, "warna": {"kulit": "#e8b088", "rambut": "#d9b8b0", "pakaian": "#9a6a38", "celana": "#9a6a38", "aksesori": "#d9b8b0", "outline": "#241a12"}, "outline": {"tebal": 3.2, "warna": "#241a12"}, "model": {"mata": "oval", "alis": "lengkung", "mulut": "kecil", "aksesori": "tidak-ada", "rambut": "hijab", "pakaian": "kemeja", "celana": "rok"}, "ekspresiBawaan": "netral", "rig": {"neck": {"anchor": [0, 0.811]}, "head": {"anchor": [0, 0]}, "armLowerR": {"anchor": [0, -0.279]}, "handR": {"anchor": [0, -0.361]}, "armLowerL": {"anchor": [0, -0.279]}, "handL": {"anchor": [0, -0.361]}, "legLowerR": {"anchor": [0, -0.911]}, "feetR": {"anchor": [0, -0.214]}, "legLowerL": {"anchor": [0, -0.911]}, "feetL": {"anchor": [0, -0.214]}, "mouth": {"anchor": [0, 0.174], "ukuran": [0.17, 0.11]}}, "asetSVG": {}, "asetGambar": {"head": {"src": "assets/characters/ibu-kampung-2d/parts/head.png", "ukuran": [0.499, 0.696], "pivot": [0.0, -0.215], "belakang": {"src": "assets/characters/ibu-kampung-2d/parts/belakang-head.png", "ukuran": [0.478, 0.698], "pivot": [0.0, -0.214]}, "samping": {"src": "assets/characters/ibu-kampung-2d/parts/samping-head.png", "ukuran": [0.502, 0.671], "pivot": [-0.015, -0.201]}}, "armUpperR": {"src": "assets/characters/ibu-kampung-2d/parts/armUpperR.png", "ukuran": [0.375, 0.405], "pivot": [-0.012, 0.117], "anchor": [-0.233, 0.704], "belakang": {"src": "assets/characters/ibu-kampung-2d/parts/belakang-armUpperR.png", "ukuran": [0.281, 0.459], "pivot": [-0.01, 0.144], "anchor": [-0.322, 0.663]}, "samping": {"src": "assets/characters/ibu-kampung-2d/parts/samping-armUpperR.png", "ukuran": [0.147, 0.863], "pivot": [0.021, 0.346], "anchor": [-0.035, 0.771]}}, "armLowerR": {"src": "assets/characters/ibu-kampung-2d/parts/armLowerR.png", "ukuran": [0.228, 0.59], "pivot": [-0.021, 0.228], "belakang": {"src": "assets/characters/ibu-kampung-2d/parts/belakang-armLowerR.png", "ukuran": [0.188, 0.612], "pivot": [-0.025, 0.239]}, "samping": {"src": "assets/characters/ibu-kampung-2d/parts/samping-armLowerR.png", "ukuran": [0.113, 0.368], "pivot": [0.021, 0.117]}}, "armUpperL": {"src": "assets/characters/ibu-kampung-2d/parts/armUpperL.png", "ukuran": [0.375, 0.405], "pivot": [0.011, 0.117], "anchor": [0.232, 0.704], "belakang": {"src": "assets/characters/ibu-kampung-2d/parts/belakang-armUpperL.png", "ukuran": [0.281, 0.459], "pivot": [0.007, 0.144], "anchor": [0.32, 0.663]}, "samping": {"src": "assets/characters/ibu-kampung-2d/parts/samping-armUpperL.png", "ukuran": [0.147, 0.863], "pivot": [0.021, 0.346], "anchor": [0.035, 0.771]}}, "armLowerL": {"src": "assets/characters/ibu-kampung-2d/parts/armLowerL.png", "ukuran": [0.228, 0.59], "pivot": [0.019, 0.228], "belakang": {"src": "assets/characters/ibu-kampung-2d/parts/belakang-armLowerL.png", "ukuran": [0.188, 0.612], "pivot": [0.023, 0.239]}, "samping": {"src": "assets/characters/ibu-kampung-2d/parts/samping-armLowerL.png", "ukuran": [0.113, 0.368], "pivot": [0.021, 0.117]}}, "torso": {"src": "assets/characters/ibu-kampung-2d/parts/torso.png", "ukuran": [0.802, 0.869], "pivot": [0.0, -0.435], "belakang": {"src": "assets/characters/ibu-kampung-2d/parts/belakang-torso.png", "ukuran": [0.835, 0.871], "pivot": [0.0, -0.435]}, "samping": {"src": "assets/characters/ibu-kampung-2d/parts/samping-torso.png", "ukuran": [0.642, 0.898], "pivot": [-0.0, -0.449]}}, "legUpperR": {"src": "assets/characters/ibu-kampung-2d/parts/legUpperR.png", "ukuran": [0.387, 1.192], "pivot": [0.0, 0.49], "anchor": [-0.179, 0.0], "belakang": {"src": "assets/characters/ibu-kampung-2d/parts/belakang-legUpperR.png", "ukuran": [0.387, 1.14], "pivot": [-0.001, 0.463], "anchor": [-0.179, 0.0]}, "samping": {"src": "assets/characters/ibu-kampung-2d/parts/samping-legUpperR.png", "ukuran": [0.554, 1.124], "pivot": [-0.031, 0.455], "anchor": [-0.04, 0.0]}}, "feetR": {"src": "assets/characters/ibu-kampung-2d/parts/feetR.png", "ukuran": [0.246, 0.243], "pivot": [0.039, 0.039], "belakang": {"src": "assets/characters/ibu-kampung-2d/parts/belakang-feetR.png", "ukuran": [0.24, 0.296], "pivot": [0.004, 0.013]}, "samping": {"src": "assets/characters/ibu-kampung-2d/parts/samping-feetR.png", "ukuran": [0.441, 0.308], "pivot": [-0.094, 0.007]}}, "legUpperL": {"src": "assets/characters/ibu-kampung-2d/parts/legUpperL.png", "ukuran": [0.39, 1.192], "pivot": [0.0, 0.49], "anchor": [0.181, 0.0], "belakang": {"src": "assets/characters/ibu-kampung-2d/parts/belakang-legUpperL.png", "ukuran": [0.38, 1.14], "pivot": [-0.001, 0.463], "anchor": [0.178, 0.0]}, "samping": {"src": "assets/characters/ibu-kampung-2d/parts/samping-legUpperL.png", "ukuran": [0.554, 1.124], "pivot": [-0.031, 0.455], "anchor": [0.04, 0.0]}}, "feetL": {"src": "assets/characters/ibu-kampung-2d/parts/feetL.png", "ukuran": [0.246, 0.243], "pivot": [-0.037, 0.039], "belakang": {"src": "assets/characters/ibu-kampung-2d/parts/belakang-feetL.png", "ukuran": [0.24, 0.296], "pivot": [-0.002, 0.013]}, "samping": {"src": "assets/characters/ibu-kampung-2d/parts/samping-feetL.png", "ukuran": [0.441, 0.308], "pivot": [-0.094, 0.007]}}}, "sembunyikanTanpaGambar": true, "thumbnail": "assets/characters/ibu-kampung-2d/thumbnail.png", "asetGambarEkspresi": {"surprised": {"src": "assets/characters/ibu-kampung-2d/parts/head-surprised.png", "ukuran": [0.452, 0.697], "pivot": [0.0, -0.214]}}},
    "kakek-kampung-2d": {"versi": 1, "id": "kakek-kampung-2d", "nama": "Kakek Kampung (aset 2D)", "proporsi": {"kepala": 1, "lebarBadan": 1, "panjangLengan": 1, "panjangKaki": 1.044}, "warna": {"kulit": "#d99a68", "rambut": "#e8e2d4", "pakaian": "#d8cbb2", "celana": "#8a6238", "aksesori": "#1d1712", "outline": "#241a12"}, "outline": {"tebal": 3.2, "warna": "#241a12"}, "model": {"mata": "oval", "alis": "lengkung", "mulut": "kecil", "aksesori": "tidak-ada", "rambut": "pendek", "pakaian": "kemeja", "celana": "panjang"}, "ekspresiBawaan": "netral", "rig": {"neck": {"anchor": [0, 0.878]}, "head": {"anchor": [0, 0]}, "armLowerR": {"anchor": [0, -0.297]}, "handR": {"anchor": [0, -0.382]}, "armLowerL": {"anchor": [0, -0.297]}, "handL": {"anchor": [0, -0.382]}, "legLowerR": {"anchor": [0, -0.965]}, "feetR": {"anchor": [0, -0.174]}, "legLowerL": {"anchor": [0, -0.965]}, "feetL": {"anchor": [0, -0.174]}, "mouth": {"anchor": [0, 0.142], "ukuran": [0.17, 0.11]}}, "asetSVG": {}, "asetGambar": {"head": {"src": "assets/characters/kakek-kampung-2d/parts/head.png", "ukuran": [0.455, 0.628], "pivot": [0.0, -0.182], "belakang": {"src": "assets/characters/kakek-kampung-2d/parts/belakang-head.png", "ukuran": [0.445, 0.671], "pivot": [0.0, -0.201]}, "samping": {"src": "assets/characters/kakek-kampung-2d/parts/samping-head.png", "ukuran": [0.451, 0.669], "pivot": [-0.068, -0.201]}}, "armUpperR": {"src": "assets/characters/kakek-kampung-2d/parts/armUpperR.png", "ukuran": [0.402, 0.423], "pivot": [0.007, 0.126], "anchor": [-0.217, 0.744], "belakang": {"src": "assets/characters/kakek-kampung-2d/parts/belakang-armUpperR.png", "ukuran": [0.281, 0.478], "pivot": [-0.019, 0.153], "anchor": [-0.318, 0.623]}, "samping": {"src": "assets/characters/kakek-kampung-2d/parts/samping-armUpperR.png", "ukuran": [0.161, 0.649], "pivot": [0.021, 0.239], "anchor": [-0.035, 0.744]}}, "armLowerR": {"src": "assets/characters/kakek-kampung-2d/parts/armLowerR.png", "ukuran": [0.228, 0.611], "pivot": [-0.016, 0.239], "belakang": {"src": "assets/characters/kakek-kampung-2d/parts/belakang-armLowerR.png", "ukuran": [0.188, 0.636], "pivot": [-0.025, 0.251]}, "samping": {"src": "assets/characters/kakek-kampung-2d/parts/samping-armLowerR.png", "ukuran": [0.121, 0.623], "pivot": [0.021, 0.244]}}, "armUpperL": {"src": "assets/characters/kakek-kampung-2d/parts/armUpperL.png", "ukuran": [0.402, 0.423], "pivot": [-0.009, 0.126], "anchor": [0.216, 0.744], "belakang": {"src": "assets/characters/kakek-kampung-2d/parts/belakang-armUpperL.png", "ukuran": [0.281, 0.478], "pivot": [0.015, 0.153], "anchor": [0.315, 0.623]}, "samping": {"src": "assets/characters/kakek-kampung-2d/parts/samping-armUpperL.png", "ukuran": [0.161, 0.649], "pivot": [0.021, 0.239], "anchor": [0.035, 0.744]}}, "armLowerL": {"src": "assets/characters/kakek-kampung-2d/parts/armLowerL.png", "ukuran": [0.228, 0.611], "pivot": [0.014, 0.239], "belakang": {"src": "assets/characters/kakek-kampung-2d/parts/belakang-armLowerL.png", "ukuran": [0.188, 0.636], "pivot": [0.023, 0.251]}, "samping": {"src": "assets/characters/kakek-kampung-2d/parts/samping-armLowerL.png", "ukuran": [0.121, 0.623], "pivot": [0.021, 0.244]}}, "torso": {"src": "assets/characters/kakek-kampung-2d/parts/torso.png", "ukuran": [0.812, 0.993], "pivot": [0.0, -0.442], "belakang": {"src": "assets/characters/kakek-kampung-2d/parts/belakang-torso.png", "ukuran": [0.807, 1.113], "pivot": [0.0, -0.341]}, "samping": {"src": "assets/characters/kakek-kampung-2d/parts/samping-torso.png", "ukuran": [0.518, 1.099], "pivot": [-0.0, -0.349]}}, "legUpperR": {"src": "assets/characters/kakek-kampung-2d/parts/legUpperR.png", "ukuran": [0.34, 0.975], "pivot": [-0.001, 0.476], "anchor": [-0.155, 0.0], "belakang": {"src": "assets/characters/kakek-kampung-2d/parts/belakang-legUpperR.png", "ukuran": [0.327, 0.897], "pivot": [0.0, 0.584], "anchor": [-0.151, 0.0]}, "samping": {"src": "assets/characters/kakek-kampung-2d/parts/samping-legUpperR.png", "ukuran": [0.464, 0.884], "pivot": [-0.033, 0.564], "anchor": [-0.04, 0.0]}}, "legLowerR": {"src": "assets/characters/kakek-kampung-2d/parts/legLowerR.png", "ukuran": [0.146, 0.267], "pivot": [0.0, 0.066], "belakang": {"src": "assets/characters/kakek-kampung-2d/parts/belakang-legLowerR.png", "ukuran": [0.146, 0.267], "pivot": [0.0, 0.067]}, "samping": {"src": "assets/characters/kakek-kampung-2d/parts/samping-legLowerR.png", "ukuran": [0.193, 0.268], "pivot": [0.03, 0.067]}}, "feetR": {"src": "assets/characters/kakek-kampung-2d/parts/feetR.png", "ukuran": [0.267, 0.229], "pivot": [0.098, 0.033], "belakang": {"src": "assets/characters/kakek-kampung-2d/parts/belakang-feetR.png", "ukuran": [0.267, 0.229], "pivot": [0.072, 0.033]}, "samping": {"src": "assets/characters/kakek-kampung-2d/parts/samping-feetR.png", "ukuran": [0.442, 0.227], "pivot": [-0.054, 0.034]}}, "legUpperL": {"src": "assets/characters/kakek-kampung-2d/parts/legUpperL.png", "ukuran": [0.34, 0.975], "pivot": [-0.001, 0.476], "anchor": [0.157, 0.0], "belakang": {"src": "assets/characters/kakek-kampung-2d/parts/belakang-legUpperL.png", "ukuran": [0.331, 0.897], "pivot": [0.0, 0.584], "anchor": [0.153, 0.0]}, "samping": {"src": "assets/characters/kakek-kampung-2d/parts/samping-legUpperL.png", "ukuran": [0.464, 0.884], "pivot": [-0.033, 0.564], "anchor": [0.04, 0.0]}}, "legLowerL": {"src": "assets/characters/kakek-kampung-2d/parts/legLowerL.png", "ukuran": [0.146, 0.267], "pivot": [0.0, 0.066], "belakang": {"src": "assets/characters/kakek-kampung-2d/parts/belakang-legLowerL.png", "ukuran": [0.143, 0.267], "pivot": [0.0, 0.067]}, "samping": {"src": "assets/characters/kakek-kampung-2d/parts/samping-legLowerL.png", "ukuran": [0.193, 0.268], "pivot": [0.03, 0.067]}}, "feetL": {"src": "assets/characters/kakek-kampung-2d/parts/feetL.png", "ukuran": [0.267, 0.229], "pivot": [-0.1, 0.033], "belakang": {"src": "assets/characters/kakek-kampung-2d/parts/belakang-feetL.png", "ukuran": [0.267, 0.229], "pivot": [-0.076, 0.033]}, "samping": {"src": "assets/characters/kakek-kampung-2d/parts/samping-feetL.png", "ukuran": [0.442, 0.227], "pivot": [-0.054, 0.034]}}}, "sembunyikanTanpaGambar": true, "thumbnail": "assets/characters/kakek-kampung-2d/thumbnail.png", "asetGambarEkspresi": {"sad": {"src": "assets/characters/kakek-kampung-2d/parts/head-sad.png", "ukuran": [0.41, 0.63], "pivot": [0.0, -0.181]}}},
    "bapak-ronda-2d": {"versi": 1, "id": "bapak-ronda-2d", "nama": "Bapak Ronda / Linmas (aset 2D)", "proporsi": {"kepala": 1, "lebarBadan": 1, "panjangLengan": 1, "panjangKaki": 1.044}, "warna": {"kulit": "#c98d5f", "rambut": "#1d1712", "pakaian": "#5a7a4a", "celana": "#5a7a4a", "aksesori": "#3f5a34", "outline": "#1e2420"}, "outline": {"tebal": 3.2, "warna": "#1e2420"}, "model": {"mata": "oval", "alis": "lengkung", "mulut": "kecil", "aksesori": "tidak-ada", "rambut": "topi", "pakaian": "kemeja", "celana": "panjang"}, "ekspresiBawaan": "netral", "rig": {"neck": {"anchor": [0, 0.878]}, "head": {"anchor": [0, 0]}, "armLowerR": {"anchor": [0, -0.297]}, "handR": {"anchor": [0, -0.387]}, "armLowerL": {"anchor": [0, -0.297]}, "handL": {"anchor": [0, -0.387]}, "legLowerR": {"anchor": [0, -0.523]}, "feetR": {"anchor": [0, -0.389]}, "legLowerL": {"anchor": [0, -0.523]}, "feetL": {"anchor": [0, -0.389]}, "mouth": {"anchor": [0, 0.142], "ukuran": [0.17, 0.11]}}, "asetSVG": {}, "asetGambar": {"head": {"src": "assets/characters/bapak-ronda-2d/parts/head.png", "ukuran": [0.442, 0.63], "pivot": [0.0, -0.181], "belakang": {"src": "assets/characters/bapak-ronda-2d/parts/belakang-head.png", "ukuran": [0.416, 0.643], "pivot": [0.0, -0.188]}, "samping": {"src": "assets/characters/bapak-ronda-2d/parts/samping-head.png", "ukuran": [0.397, 0.615], "pivot": [-0.026, -0.175]}}, "armUpperR": {"src": "assets/characters/bapak-ronda-2d/parts/armUpperR.png", "ukuran": [0.402, 0.423], "pivot": [0.001, 0.126], "anchor": [-0.244, 0.744], "belakang": {"src": "assets/characters/bapak-ronda-2d/parts/belakang-armUpperR.png", "ukuran": [0.281, 0.429], "pivot": [-0.007, 0.129], "anchor": [-0.342, 0.677]}, "samping": {"src": "assets/characters/bapak-ronda-2d/parts/samping-armUpperR.png", "ukuran": [0.166, 0.636], "pivot": [0.021, 0.232], "anchor": [-0.035, 0.811]}}, "armLowerR": {"src": "assets/characters/bapak-ronda-2d/parts/armLowerR.png", "ukuran": [0.228, 0.616], "pivot": [-0.018, 0.241], "belakang": {"src": "assets/characters/bapak-ronda-2d/parts/belakang-armLowerR.png", "ukuran": [0.188, 0.576], "pivot": [-0.021, 0.221]}, "samping": {"src": "assets/characters/bapak-ronda-2d/parts/samping-armLowerR.png", "ukuran": [0.121, 0.649], "pivot": [0.021, 0.258]}}, "armUpperL": {"src": "assets/characters/bapak-ronda-2d/parts/armUpperL.png", "ukuran": [0.402, 0.423], "pivot": [-0.002, 0.126], "anchor": [0.243, 0.744], "belakang": {"src": "assets/characters/bapak-ronda-2d/parts/belakang-armUpperL.png", "ukuran": [0.281, 0.429], "pivot": [0.006, 0.129], "anchor": [0.34, 0.677]}, "samping": {"src": "assets/characters/bapak-ronda-2d/parts/samping-armUpperL.png", "ukuran": [0.166, 0.636], "pivot": [0.021, 0.232], "anchor": [0.035, 0.811]}}, "armLowerL": {"src": "assets/characters/bapak-ronda-2d/parts/armLowerL.png", "ukuran": [0.228, 0.616], "pivot": [0.015, 0.241], "belakang": {"src": "assets/characters/bapak-ronda-2d/parts/belakang-armLowerL.png", "ukuran": [0.188, 0.576], "pivot": [0.02, 0.221]}, "samping": {"src": "assets/characters/bapak-ronda-2d/parts/samping-armLowerL.png", "ukuran": [0.121, 0.649], "pivot": [0.021, 0.258]}}, "torso": {"src": "assets/characters/bapak-ronda-2d/parts/torso.png", "ukuran": [0.866, 0.897], "pivot": [0.0, -0.49], "belakang": {"src": "assets/characters/bapak-ronda-2d/parts/belakang-torso.png", "ukuran": [0.881, 0.778], "pivot": [0.0, -0.537]}, "samping": {"src": "assets/characters/bapak-ronda-2d/parts/samping-torso.png", "ukuran": [0.564, 0.897], "pivot": [-0.0, -0.502]}}, "legUpperR": {"src": "assets/characters/bapak-ronda-2d/parts/legUpperR.png", "ukuran": [0.32, 0.708], "pivot": [0.0, 0.248], "anchor": [-0.172, 0.0], "belakang": {"src": "assets/characters/bapak-ronda-2d/parts/belakang-legUpperR.png", "ukuran": [0.321, 0.832], "pivot": [0.0, 0.187], "anchor": [-0.171, 0.0]}, "samping": {"src": "assets/characters/bapak-ronda-2d/parts/samping-legUpperR.png", "ukuran": [0.454, 0.736], "pivot": [-0.017, 0.234], "anchor": [-0.04, 0.0]}}, "legLowerR": {"src": "assets/characters/bapak-ronda-2d/parts/legLowerR.png", "ukuran": [0.287, 0.482], "pivot": [0.0, 0.176], "belakang": {"src": "assets/characters/bapak-ronda-2d/parts/belakang-legLowerR.png", "ukuran": [0.284, 0.485], "pivot": [0.0, 0.174]}, "samping": {"src": "assets/characters/bapak-ronda-2d/parts/samping-legLowerR.png", "ukuran": [0.305, 0.483], "pivot": [0.017, 0.174]}}, "feetR": {"src": "assets/characters/bapak-ronda-2d/parts/feetR.png", "ukuran": [0.28, 0.455], "pivot": [0.101, 0.148], "belakang": {"src": "assets/characters/bapak-ronda-2d/parts/belakang-feetR.png", "ukuran": [0.264, 0.387], "pivot": [0.066, 0.182]}, "samping": {"src": "assets/characters/bapak-ronda-2d/parts/samping-feetR.png", "ukuran": [0.457, 0.414], "pivot": [-0.073, 0.168]}}, "legUpperL": {"src": "assets/characters/bapak-ronda-2d/parts/legUpperL.png", "ukuran": [0.324, 0.708], "pivot": [0.0, 0.248], "anchor": [0.17, 0.0], "belakang": {"src": "assets/characters/bapak-ronda-2d/parts/belakang-legUpperL.png", "ukuran": [0.321, 0.832], "pivot": [0.0, 0.187], "anchor": [0.168, 0.0]}, "samping": {"src": "assets/characters/bapak-ronda-2d/parts/samping-legUpperL.png", "ukuran": [0.454, 0.736], "pivot": [-0.017, 0.234], "anchor": [0.04, 0.0]}}, "legLowerL": {"src": "assets/characters/bapak-ronda-2d/parts/legLowerL.png", "ukuran": [0.287, 0.482], "pivot": [0.0, 0.176], "belakang": {"src": "assets/characters/bapak-ronda-2d/parts/belakang-legLowerL.png", "ukuran": [0.284, 0.485], "pivot": [0.0, 0.174]}, "samping": {"src": "assets/characters/bapak-ronda-2d/parts/samping-legLowerL.png", "ukuran": [0.305, 0.483], "pivot": [0.017, 0.174]}}, "feetL": {"src": "assets/characters/bapak-ronda-2d/parts/feetL.png", "ukuran": [0.283, 0.455], "pivot": [-0.105, 0.148], "belakang": {"src": "assets/characters/bapak-ronda-2d/parts/belakang-feetL.png", "ukuran": [0.267, 0.387], "pivot": [-0.065, 0.182]}, "samping": {"src": "assets/characters/bapak-ronda-2d/parts/samping-feetL.png", "ukuran": [0.457, 0.414], "pivot": [-0.073, 0.168]}}}, "sembunyikanTanpaGambar": true, "thumbnail": "assets/characters/bapak-ronda-2d/thumbnail.png"},
    "ojol-2d": {"versi": 1, "id": "ojol-2d", "nama": "Pemuda Ojol (aset 2D)", "proporsi": {"kepala": 1, "lebarBadan": 1, "panjangLengan": 1, "panjangKaki": 1.044}, "warna": {"kulit": "#e0a878", "rambut": "#1d1712", "pakaian": "#22b84a", "celana": "#2e3a4a", "aksesori": "#159a38", "outline": "#1e2420"}, "outline": {"tebal": 3.2, "warna": "#1e2420"}, "model": {"mata": "oval", "alis": "lengkung", "mulut": "kecil", "aksesori": "tidak-ada", "rambut": "pendek", "pakaian": "jaket", "celana": "panjang"}, "ekspresiBawaan": "netral", "rig": {"neck": {"anchor": [0, 0.878]}, "head": {"anchor": [0, 0]}, "armLowerR": {"anchor": [0, -0.3]}, "handR": {"anchor": [0, -0.441]}, "armLowerL": {"anchor": [0, -0.3]}, "handL": {"anchor": [0, -0.441]}, "legLowerR": {"anchor": [0, -0.563]}, "feetR": {"anchor": [0, -0.509]}, "legLowerL": {"anchor": [0, -0.563]}, "feetL": {"anchor": [0, -0.509]}, "mouth": {"anchor": [0, 0.142], "ukuran": [0.17, 0.11]}}, "asetSVG": {}, "asetGambar": {"head": {"src": "assets/characters/ojol-2d/parts/head.png", "ukuran": [0.453, 0.629], "pivot": [0.0, -0.181], "belakang": {"src": "assets/characters/ojol-2d/parts/belakang-head.png", "ukuran": [0.423, 0.642], "pivot": [0.0, -0.188]}, "samping": {"src": "assets/characters/ojol-2d/parts/samping-head.png", "ukuran": [0.415, 0.63], "pivot": [-0.03, -0.181]}}, "armUpperR": {"src": "assets/characters/ojol-2d/parts/armUpperR.png", "ukuran": [0.402, 0.426], "pivot": [0.003, 0.127], "anchor": [-0.231, 0.744], "belakang": {"src": "assets/characters/ojol-2d/parts/belakang-armUpperR.png", "ukuran": [0.281, 0.404], "pivot": [-0.011, 0.116], "anchor": [-0.338, 0.65]}, "samping": {"src": "assets/characters/ojol-2d/parts/samping-armUpperR.png", "ukuran": [0.174, 0.649], "pivot": [0.021, 0.239], "anchor": [-0.035, 0.771]}}, "armLowerR": {"src": "assets/characters/ojol-2d/parts/armLowerR.png", "ukuran": [0.228, 0.67], "pivot": [-0.025, 0.268], "belakang": {"src": "assets/characters/ojol-2d/parts/belakang-armLowerR.png", "ukuran": [0.188, 0.605], "pivot": [-0.024, 0.236]}, "samping": {"src": "assets/characters/ojol-2d/parts/samping-armLowerR.png", "ukuran": [0.134, 0.569], "pivot": [0.021, 0.217]}}, "armUpperL": {"src": "assets/characters/ojol-2d/parts/armUpperL.png", "ukuran": [0.402, 0.426], "pivot": [-0.005, 0.127], "anchor": [0.229, 0.744], "belakang": {"src": "assets/characters/ojol-2d/parts/belakang-armUpperL.png", "ukuran": [0.281, 0.404], "pivot": [0.008, 0.116], "anchor": [0.336, 0.65]}, "samping": {"src": "assets/characters/ojol-2d/parts/samping-armUpperL.png", "ukuran": [0.174, 0.649], "pivot": [0.021, 0.239], "anchor": [0.035, 0.771]}}, "armLowerL": {"src": "assets/characters/ojol-2d/parts/armLowerL.png", "ukuran": [0.228, 0.67], "pivot": [0.025, 0.268], "belakang": {"src": "assets/characters/ojol-2d/parts/belakang-armLowerL.png", "ukuran": [0.188, 0.605], "pivot": [0.022, 0.236]}, "samping": {"src": "assets/characters/ojol-2d/parts/samping-armLowerL.png", "ukuran": [0.134, 0.569], "pivot": [0.021, 0.217]}}, "torso": {"src": "assets/characters/ojol-2d/parts/torso.png", "ukuran": [0.839, 0.937], "pivot": [0.0, -0.468], "belakang": {"src": "assets/characters/ojol-2d/parts/belakang-torso.png", "ukuran": [0.866, 0.964], "pivot": [0.0, -0.442]}, "samping": {"src": "assets/characters/ojol-2d/parts/samping-torso.png", "ukuran": [0.556, 1.005], "pivot": [-0.0, -0.436]}}, "legUpperR": {"src": "assets/characters/ojol-2d/parts/legUpperR.png", "ukuran": [0.267, 0.711], "pivot": [0.0, 0.288], "anchor": [-0.157, 0.0], "belakang": {"src": "assets/characters/ojol-2d/parts/belakang-legUpperR.png", "ukuran": [0.276, 0.685], "pivot": [0.0, 0.302], "anchor": [-0.163, 0.0]}, "samping": {"src": "assets/characters/ojol-2d/parts/samping-legUpperR.png", "ukuran": [0.34, 0.659], "pivot": [-0.03, 0.315], "anchor": [-0.04, 0.0]}}, "legLowerR": {"src": "assets/characters/ojol-2d/parts/legLowerR.png", "ukuran": [0.213, 0.606], "pivot": [0.0, 0.235], "belakang": {"src": "assets/characters/ojol-2d/parts/belakang-legLowerR.png", "ukuran": [0.233, 0.605], "pivot": [0.0, 0.234]}, "samping": {"src": "assets/characters/ojol-2d/parts/samping-legLowerR.png", "ukuran": [0.233, 0.605], "pivot": [0.032, 0.234]}}, "feetR": {"src": "assets/characters/ojol-2d/parts/feetR.png", "ukuran": [0.271, 0.294], "pivot": [0.12, 0.067], "belakang": {"src": "assets/characters/ojol-2d/parts/belakang-feetR.png", "ukuran": [0.279, 0.294], "pivot": [0.079, 0.068]}, "samping": {"src": "assets/characters/ojol-2d/parts/samping-feetR.png", "ukuran": [0.463, 0.294], "pivot": [-0.089, 0.068]}}, "legUpperL": {"src": "assets/characters/ojol-2d/parts/legUpperL.png", "ukuran": [0.271, 0.711], "pivot": [0.0, 0.288], "anchor": [0.159, 0.0], "belakang": {"src": "assets/characters/ojol-2d/parts/belakang-legUpperL.png", "ukuran": [0.279, 0.685], "pivot": [0.0, 0.302], "anchor": [0.15, 0.0]}, "samping": {"src": "assets/characters/ojol-2d/parts/samping-legUpperL.png", "ukuran": [0.34, 0.659], "pivot": [-0.03, 0.315], "anchor": [0.04, 0.0]}}, "legLowerL": {"src": "assets/characters/ojol-2d/parts/legLowerL.png", "ukuran": [0.217, 0.606], "pivot": [0.0, 0.235], "belakang": {"src": "assets/characters/ojol-2d/parts/belakang-legLowerL.png", "ukuran": [0.233, 0.605], "pivot": [0.0, 0.234]}, "samping": {"src": "assets/characters/ojol-2d/parts/samping-legLowerL.png", "ukuran": [0.233, 0.605], "pivot": [0.032, 0.234]}}, "feetL": {"src": "assets/characters/ojol-2d/parts/feetL.png", "ukuran": [0.267, 0.294], "pivot": [-0.124, 0.067], "belakang": {"src": "assets/characters/ojol-2d/parts/belakang-feetL.png", "ukuran": [0.279, 0.294], "pivot": [-0.075, 0.068]}, "samping": {"src": "assets/characters/ojol-2d/parts/samping-feetL.png", "ukuran": [0.463, 0.294], "pivot": [-0.089, 0.068]}}}, "sembunyikanTanpaGambar": true, "thumbnail": "assets/characters/ojol-2d/thumbnail.png", "asetGambarEkspresi": {"angry": {"src": "assets/characters/ojol-2d/parts/head-angry.png", "ukuran": [0.416, 0.63], "pivot": [0.0, -0.181]}}},
    "anak-kampung-2d": {"versi": 1, "id": "anak-kampung-2d", "nama": "Anak Kampung (aset 2D)", "proporsi": {"kepala": 1, "lebarBadan": 1, "panjangLengan": 1, "panjangKaki": 0.981}, "warna": {"kulit": "#eab086", "rambut": "#241a12", "pakaian": "#f2ead8", "celana": "#7a6a58", "aksesori": "#8a5a3a", "outline": "#241a12"}, "outline": {"tebal": 3.2, "warna": "#241a12"}, "model": {"mata": "oval", "alis": "lengkung", "mulut": "kecil", "aksesori": "ransel", "rambut": "pendek", "pakaian": "kaos", "celana": "pendek"}, "ekspresiBawaan": "netral", "rig": {"neck": {"anchor": [0, 0.864]}, "head": {"anchor": [0, 0]}, "armLowerR": {"anchor": [0, -0.297]}, "handR": {"anchor": [0, -0.434]}, "armLowerL": {"anchor": [0, -0.297]}, "handL": {"anchor": [0, -0.434]}, "legLowerR": {"anchor": [0, -0.442]}, "feetR": {"anchor": [0, -0.576]}, "legLowerL": {"anchor": [0, -0.442]}, "feetL": {"anchor": [0, -0.576]}, "mouth": {"anchor": [0, 0.161], "ukuran": [0.17, 0.11]}}, "asetSVG": {}, "asetGambar": {"head": {"src": "assets/characters/anak-kampung-2d/parts/head.png", "ukuran": [0.646, 0.709], "pivot": [0.0, -0.222], "belakang": {"src": "assets/characters/anak-kampung-2d/parts/belakang-head.png", "ukuran": [0.666, 0.776], "pivot": [0.0, -0.255]}, "samping": {"src": "assets/characters/anak-kampung-2d/parts/samping-head.png", "ukuran": [0.61, 0.749], "pivot": [0.063, -0.242]}}, "armUpperR": {"src": "assets/characters/anak-kampung-2d/parts/armUpperR.png", "ukuran": [0.402, 0.423], "pivot": [-0.004, 0.126], "anchor": [-0.176, 0.73], "belakang": {"src": "assets/characters/anak-kampung-2d/parts/belakang-armUpperR.png", "ukuran": [0.281, 0.441], "pivot": [-0.037, 0.135], "anchor": [-0.275, 0.583]}, "samping": {"src": "assets/characters/anak-kampung-2d/parts/samping-armUpperR.png", "ukuran": [0.139, 0.662], "pivot": [0.021, 0.245], "anchor": [-0.035, 0.717]}}, "armLowerR": {"src": "assets/characters/anak-kampung-2d/parts/armLowerR.png", "ukuran": [0.228, 0.665], "pivot": [-0.021, 0.266], "belakang": {"src": "assets/characters/anak-kampung-2d/parts/belakang-armLowerR.png", "ukuran": [0.188, 0.595], "pivot": [-0.038, 0.231]}, "samping": {"src": "assets/characters/anak-kampung-2d/parts/samping-armLowerR.png", "ukuran": [0.107, 0.612], "pivot": [0.021, 0.239]}}, "armUpperL": {"src": "assets/characters/anak-kampung-2d/parts/armUpperL.png", "ukuran": [0.402, 0.423], "pivot": [-0.002, 0.126], "anchor": [0.17, 0.73], "belakang": {"src": "assets/characters/anak-kampung-2d/parts/belakang-armUpperL.png", "ukuran": [0.281, 0.441], "pivot": [0.036, 0.135], "anchor": [0.274, 0.583]}, "samping": {"src": "assets/characters/anak-kampung-2d/parts/samping-armUpperL.png", "ukuran": [0.139, 0.662], "pivot": [0.021, 0.245], "anchor": [0.035, 0.717]}}, "armLowerL": {"src": "assets/characters/anak-kampung-2d/parts/armLowerL.png", "ukuran": [0.228, 0.665], "pivot": [0.017, 0.266], "belakang": {"src": "assets/characters/anak-kampung-2d/parts/belakang-armLowerL.png", "ukuran": [0.188, 0.595], "pivot": [0.035, 0.231]}, "samping": {"src": "assets/characters/anak-kampung-2d/parts/samping-armLowerL.png", "ukuran": [0.107, 0.612], "pivot": [0.021, 0.239]}}, "torso": {"src": "assets/characters/anak-kampung-2d/parts/torso.png", "ukuran": [0.673, 0.952], "pivot": [0.0, -0.451], "belakang": {"src": "assets/characters/anak-kampung-2d/parts/belakang-torso.png", "ukuran": [0.674, 0.899], "pivot": [0.0, -0.409]}, "samping": {"src": "assets/characters/anak-kampung-2d/parts/samping-torso.png", "ukuran": [0.525, 0.965], "pivot": [0.096, -0.402]}}, "legUpperR": {"src": "assets/characters/anak-kampung-2d/parts/legUpperR.png", "ukuran": [0.346, 0.417], "pivot": [0.0, 0.167], "anchor": [-0.164, 0.0], "belakang": {"src": "assets/characters/anak-kampung-2d/parts/belakang-legUpperR.png", "ukuran": [0.352, 0.509], "pivot": [0.0, 0.214], "anchor": [-0.161, 0.0]}, "samping": {"src": "assets/characters/anak-kampung-2d/parts/samping-legUpperR.png", "ukuran": [0.406, 0.47], "pivot": [0.025, 0.235], "anchor": [-0.04, 0.0]}}, "legLowerR": {"src": "assets/characters/anak-kampung-2d/parts/legLowerR.png", "ukuran": [0.206, 0.673], "pivot": [0.0, 0.265], "belakang": {"src": "assets/characters/anak-kampung-2d/parts/belakang-legLowerR.png", "ukuran": [0.216, 0.67], "pivot": [0.0, 0.268]}, "samping": {"src": "assets/characters/anak-kampung-2d/parts/samping-legLowerR.png", "ukuran": [0.22, 0.669], "pivot": [0.084, 0.269]}}, "feetR": {"src": "assets/characters/anak-kampung-2d/parts/feetR.png", "ukuran": [0.278, 0.269], "pivot": [0.123, 0.066], "belakang": {"src": "assets/characters/anak-kampung-2d/parts/belakang-feetR.png", "ukuran": [0.293, 0.267], "pivot": [0.068, 0.067]}, "samping": {"src": "assets/characters/anak-kampung-2d/parts/samping-feetR.png", "ukuran": [0.457, 0.267], "pivot": [-0.018, 0.068]}}, "legUpperL": {"src": "assets/characters/anak-kampung-2d/parts/legUpperL.png", "ukuran": [0.346, 0.417], "pivot": [0.0, 0.167], "anchor": [0.159, 0.0], "belakang": {"src": "assets/characters/anak-kampung-2d/parts/belakang-legUpperL.png", "ukuran": [0.348, 0.509], "pivot": [0.0, 0.214], "anchor": [0.159, 0.0]}, "samping": {"src": "assets/characters/anak-kampung-2d/parts/samping-legUpperL.png", "ukuran": [0.406, 0.47], "pivot": [0.025, 0.235], "anchor": [0.04, 0.0]}}, "legLowerL": {"src": "assets/characters/anak-kampung-2d/parts/legLowerL.png", "ukuran": [0.206, 0.673], "pivot": [0.0, 0.265], "belakang": {"src": "assets/characters/anak-kampung-2d/parts/belakang-legLowerL.png", "ukuran": [0.221, 0.67], "pivot": [0.0, 0.268]}, "samping": {"src": "assets/characters/anak-kampung-2d/parts/samping-legLowerL.png", "ukuran": [0.22, 0.669], "pivot": [0.084, 0.269]}}, "feetL": {"src": "assets/characters/anak-kampung-2d/parts/feetL.png", "ukuran": [0.283, 0.269], "pivot": [-0.126, 0.066], "belakang": {"src": "assets/characters/anak-kampung-2d/parts/belakang-feetL.png", "ukuran": [0.293, 0.267], "pivot": [-0.066, 0.067]}, "samping": {"src": "assets/characters/anak-kampung-2d/parts/samping-feetL.png", "ukuran": [0.457, 0.267], "pivot": [-0.018, 0.068]}}}, "sembunyikanTanpaGambar": true, "thumbnail": "assets/characters/anak-kampung-2d/thumbnail.png"},
    "pemuda-kuning": {"versi": 1, "id": "pemuda-kuning", "nama": "Pemuda Kaos Kuning (aset 2D)", "proporsi": {"kepala": 1, "lebarBadan": 1, "panjangLengan": 1, "panjangKaki": 1.044}, "warna": {"kulit": "#d99a68", "rambut": "#2b2118", "pakaian": "#d99a2b", "celana": "#33526e", "aksesori": "#3f5a4a", "outline": "#241a12"}, "outline": {"tebal": 3.2, "warna": "#241a12"}, "model": {"mata": "oval", "alis": "lengkung", "mulut": "kecil", "aksesori": "tidak-ada", "rambut": "pendek", "pakaian": "kaos", "celana": "pendek"}, "ekspresiBawaan": "netral", "rig": {"neck": {"anchor": [0, 0.878]}, "head": {"anchor": [0, 0]}, "armLowerR": {"anchor": [0, -0.315]}, "handR": {"anchor": [0, -0.396]}, "armLowerL": {"anchor": [0, -0.315]}, "handL": {"anchor": [0, -0.396]}, "legLowerR": {"anchor": [0, -0.576]}, "feetR": {"anchor": [0, -0.536]}, "legLowerL": {"anchor": [0, -0.576]}, "feetL": {"anchor": [0, -0.536]}, "mouth": {"anchor": [0, 0.142], "ukuran": [0.17, 0.11]}}, "asetSVG": {}, "asetGambar": {"head": {"src": "assets/characters/pemuda-kuning/parts/head.png", "ukuran": [0.478, 0.629], "pivot": [0.0, -0.181], "belakang": {"src": "assets/characters/pemuda-kuning/parts/belakang-head.png", "ukuran": [0.477, 0.629], "pivot": [0.0, -0.182]}, "samping": {"src": "assets/characters/pemuda-kuning/parts/samping-head.png", "ukuran": [0.429, 0.63], "pivot": [-0.009, -0.181]}}, "armUpperR": {"src": "assets/characters/pemuda-kuning/parts/armUpperR.png", "ukuran": [0.402, 0.441], "pivot": [0.008, 0.135], "anchor": [-0.178, 0.744], "belakang": {"src": "assets/characters/pemuda-kuning/parts/belakang-armUpperR.png", "ukuran": [0.402, 0.441], "pivot": [0.007, 0.135], "anchor": [-0.179, 0.744]}, "samping": {"src": "assets/characters/pemuda-kuning/parts/samping-armUpperR.png", "ukuran": [0.166, 0.542], "pivot": [0.021, 0.185], "anchor": [-0.035, 0.811]}}, "armLowerR": {"src": "assets/characters/pemuda-kuning/parts/armLowerR.png", "ukuran": [0.228, 0.624], "pivot": [-0.017, 0.245], "belakang": {"src": "assets/characters/pemuda-kuning/parts/belakang-armLowerR.png", "ukuran": [0.228, 0.623], "pivot": [-0.018, 0.244]}, "samping": {"src": "assets/characters/pemuda-kuning/parts/samping-armLowerR.png", "ukuran": [0.129, 0.609], "pivot": [0.021, 0.237]}}, "armUpperL": {"src": "assets/characters/pemuda-kuning/parts/armUpperL.png", "ukuran": [0.402, 0.441], "pivot": [-0.01, 0.135], "anchor": [0.177, 0.744], "belakang": {"src": "assets/characters/pemuda-kuning/parts/belakang-armUpperL.png", "ukuran": [0.402, 0.441], "pivot": [-0.01, 0.135], "anchor": [0.176, 0.744]}, "samping": {"src": "assets/characters/pemuda-kuning/parts/samping-armUpperL.png", "ukuran": [0.166, 0.542], "pivot": [0.021, 0.185], "anchor": [0.035, 0.811]}}, "armLowerL": {"src": "assets/characters/pemuda-kuning/parts/armLowerL.png", "ukuran": [0.228, 0.624], "pivot": [0.013, 0.245], "belakang": {"src": "assets/characters/pemuda-kuning/parts/belakang-armLowerL.png", "ukuran": [0.228, 0.623], "pivot": [0.015, 0.244]}, "samping": {"src": "assets/characters/pemuda-kuning/parts/samping-armLowerL.png", "ukuran": [0.129, 0.609], "pivot": [0.021, 0.237]}}, "torso": {"src": "assets/characters/pemuda-kuning/parts/torso.png", "ukuran": [0.712, 0.911], "pivot": [0.0, -0.482], "belakang": {"src": "assets/characters/pemuda-kuning/parts/belakang-torso.png", "ukuran": [0.711, 0.911], "pivot": [0.0, -0.484]}, "samping": {"src": "assets/characters/pemuda-kuning/parts/samping-torso.png", "ukuran": [0.458, 0.911], "pivot": [-0.0, -0.483]}}, "legUpperR": {"src": "assets/characters/pemuda-kuning/parts/legUpperR.png", "ukuran": [0.248, 0.618], "pivot": [0.0, 0.214], "anchor": [-0.141, 0.0], "belakang": {"src": "assets/characters/pemuda-kuning/parts/belakang-legUpperR.png", "ukuran": [0.254, 0.617], "pivot": [0.0, 0.215], "anchor": [-0.137, 0.0]}, "samping": {"src": "assets/characters/pemuda-kuning/parts/samping-legUpperR.png", "ukuran": [0.326, 0.616], "pivot": [-0.026, 0.214], "anchor": [-0.04, 0.0]}}, "legLowerR": {"src": "assets/characters/pemuda-kuning/parts/legLowerR.png", "ukuran": [0.162, 0.629], "pivot": [0.0, 0.247], "belakang": {"src": "assets/characters/pemuda-kuning/parts/belakang-legLowerR.png", "ukuran": [0.171, 0.629], "pivot": [0.0, 0.247]}, "samping": {"src": "assets/characters/pemuda-kuning/parts/samping-legLowerR.png", "ukuran": [0.212, 0.659], "pivot": [0.017, 0.235]}}, "feetR": {"src": "assets/characters/pemuda-kuning/parts/feetR.png", "ukuran": [0.236, 0.242], "pivot": [0.097, 0.053], "belakang": {"src": "assets/characters/pemuda-kuning/parts/belakang-feetR.png", "ukuran": [0.246, 0.24], "pivot": [0.064, 0.054]}, "samping": {"src": "assets/characters/pemuda-kuning/parts/samping-feetR.png", "ukuran": [0.412, 0.241], "pivot": [-0.057, 0.054]}}, "legUpperL": {"src": "assets/characters/pemuda-kuning/parts/legUpperL.png", "ukuran": [0.253, 0.618], "pivot": [0.0, 0.214], "anchor": [0.141, 0.0], "belakang": {"src": "assets/characters/pemuda-kuning/parts/belakang-legUpperL.png", "ukuran": [0.254, 0.617], "pivot": [0.0, 0.215], "anchor": [0.137, 0.0]}, "samping": {"src": "assets/characters/pemuda-kuning/parts/samping-legUpperL.png", "ukuran": [0.326, 0.616], "pivot": [-0.026, 0.214], "anchor": [0.04, 0.0]}}, "legLowerL": {"src": "assets/characters/pemuda-kuning/parts/legLowerL.png", "ukuran": [0.162, 0.629], "pivot": [0.0, 0.247], "belakang": {"src": "assets/characters/pemuda-kuning/parts/belakang-legLowerL.png", "ukuran": [0.171, 0.629], "pivot": [0.0, 0.247]}, "samping": {"src": "assets/characters/pemuda-kuning/parts/samping-legLowerL.png", "ukuran": [0.212, 0.659], "pivot": [0.017, 0.235]}}, "feetL": {"src": "assets/characters/pemuda-kuning/parts/feetL.png", "ukuran": [0.236, 0.242], "pivot": [-0.094, 0.053], "belakang": {"src": "assets/characters/pemuda-kuning/parts/belakang-feetL.png", "ukuran": [0.243, 0.24], "pivot": [-0.063, 0.054]}, "samping": {"src": "assets/characters/pemuda-kuning/parts/samping-feetL.png", "ukuran": [0.412, 0.241], "pivot": [-0.057, 0.054]}}}, "sembunyikanTanpaGambar": true, "thumbnail": "assets/characters/pemuda-kuning/thumbnail.png", "asetGambarEkspresi": {"happy": {"src": "assets/characters/pemuda-kuning/parts/head-happy.png", "ukuran": [0.383, 0.63], "pivot": [0.0, -0.181]}, "sad": {"src": "assets/characters/pemuda-kuning/parts/head-sad.png", "ukuran": [0.383, 0.63], "pivot": [0.0, -0.181]}, "surprised": {"src": "assets/characters/pemuda-kuning/parts/head-surprised.png", "ukuran": [0.385, 0.63], "pivot": [0.0, -0.181]}, "angry": {"src": "assets/characters/pemuda-kuning/parts/head-angry.png", "ukuran": [0.386, 0.63], "pivot": [0.0, -0.181]}}},
    /* SELESAI PRESET ASET GAMBAR */
  };

  // ================= validasi + migrasi schema =================
  const WARNA_BAWAAN = { kulit: '#f2c79b', rambut: '#2b2118',
    pakaian: '#3b6ea5', celana: '#37474f', aksesori: '#e94f64', outline: '#26221f' };
  function normalisasiWarna(v) {
    if (typeof v === 'number' && isFinite(v))
      return '#' + (v & 0xffffff).toString(16).padStart(6, '0');
    if (typeof v !== 'string') return null;
    const s = v.trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(s)) return s;
    if (/^#[0-9a-f]{3}$/.test(s))
      return '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    return null;
  }
  // migrasi versi lama (0 / tanpa versi, field datar) -> schema v1
  function migrasiKarakter(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    if (obj.versi === VERSI_SCHEMA) return obj;
    if (obj.versi != null && obj.versi > VERSI_SCHEMA) return obj; // divalidasi
    const ambil = (...kunci) => {
      for (const k of kunci) if (obj[k] !== undefined) return obj[k];
      return undefined;
    };
    return {
      versi: VERSI_SCHEMA,
      id: ambil('id'),
      nama: ambil('nama', 'name'),
      proporsi: obj.proporsi || {
        kepala: ambil('kepala', 'headScale'),
        lebarBadan: ambil('lebarBadan', 'bodyWidth'),
        panjangLengan: ambil('panjangLengan', 'armLength'),
        panjangKaki: ambil('panjangKaki', 'legLength'),
      },
      warna: obj.warna || {
        kulit: ambil('kulit', 'warnaKulit', 'skin'),
        rambut: ambil('warnaRambut', 'hairColor'),
        pakaian: ambil('baju', 'warnaBaju', 'shirt', 'warna'),
        celana: ambil('warnaCelana', 'pants'),
        aksesori: ambil('warnaAksesori', 'accent'),
        outline: ambil('warnaOutline', 'garis'),
      },
      outline: obj.outline,
      model: obj.model || {
        mata: ambil('mata'), alis: ambil('alis'), mulut: ambil('mulut'),
        rambut: ambil('rambut', 'hair'), aksesori: ambil('aksesori', 'accessory'),
        pakaian: ambil('pakaian', 'clothes'), celana: ambil('celana'),
      },
      ekspresiBawaan: ambil('ekspresiBawaan', 'ekspresi', 'expression'),
      rig: obj.rig || {},
      asetSVG: obj.asetSVG || obj.aset || {},
      asetGambar: obj.asetGambar,
      asetGambarEkspresi: obj.asetGambarEkspresi,
      sembunyikanTanpaGambar: obj.sembunyikanTanpaGambar,
      thumbnail: obj.thumbnail,
    };
  }
  /*
   * validasiKarakter(obj) -> { sah, error[], karakter }
   * karakter selalu hasil normalisasi terbaik (field hilang diisi bawaan,
   * versi lama dimigrasi); null hanya bila obj bukan objek. sah=false bila
   * ada error struktural (tipe salah, warna bukan hex, model tak dikenal,
   * proporsi di luar rentang, versi lebih baru dari yang didukung).
   */
  function validasiKarakter(obj) {
    const error = [];
    if (!obj || typeof obj !== 'object' || Array.isArray(obj))
      return { sah: false, error: ['karakter harus berupa objek'], karakter: null };
    if (obj.versi != null && obj.versi > VERSI_SCHEMA)
      error.push('versi schema ' + obj.versi + ' lebih baru dari yang didukung (' +
        VERSI_SCHEMA + ')');
    const m = migrasiKarakter(obj);
    const k = {
      versi: VERSI_SCHEMA,
      id: '', nama: 'Karakter',
      proporsi: { kepala: 1, lebarBadan: 1, panjangLengan: 1, panjangKaki: 1 },
      warna: Object.assign({}, WARNA_BAWAAN),
      outline: { tebal: 3.2, warna: WARNA_BAWAAN.outline },
      model: { mata: 'bulat', alis: 'lengkung', mulut: 'standar',
        rambut: 'pendek', aksesori: 'tidak-ada', pakaian: 'kaos', celana: 'panjang' },
      ekspresiBawaan: 'netral', rig: {}, asetSVG: {}, asetGambar: {},
      asetGambarEkspresi: {}, sembunyikanTanpaGambar: false,
    };
    if (m.nama !== undefined) {
      if (typeof m.nama === 'string' && m.nama.trim()) k.nama = m.nama.trim();
      else error.push('nama harus string tidak kosong');
    }
    k.id = (typeof m.id === 'string' && m.id.trim()) ? slug(m.id) : slug(k.nama);
    const rentang = { kepala: [0.6, 1.6], lebarBadan: [0.6, 1.6],
      panjangLengan: [0.6, 1.4], panjangKaki: [0.6, 1.4] };
    if (m.proporsi !== undefined) {
      if (!m.proporsi || typeof m.proporsi !== 'object')
        error.push('proporsi harus objek');
      else for (const kunci of Object.keys(rentang)) {
        const v = m.proporsi[kunci];
        if (v === undefined) continue;
        if (typeof v !== 'number' || !isFinite(v)) {
          error.push('proporsi.' + kunci + ' harus angka'); continue;
        }
        const [lo, hi] = rentang[kunci];
        if (v < lo || v > hi)
          error.push('proporsi.' + kunci + ' di luar rentang ' + lo + '..' + hi);
        k.proporsi[kunci] = jepit(v, lo, hi);
      }
    }
    if (m.warna !== undefined) {
      if (!m.warna || typeof m.warna !== 'object') error.push('warna harus objek');
      else for (const kunci of Object.keys(WARNA_BAWAAN)) {
        const v = m.warna[kunci];
        if (v === undefined) continue;
        const w = normalisasiWarna(v);
        if (!w) error.push('warna.' + kunci + ' bukan warna hex sah: ' + v);
        else k.warna[kunci] = w;
      }
    }
    if (m.outline !== undefined) {
      if (!m.outline || typeof m.outline !== 'object')
        error.push('outline harus objek');
      else {
        if (m.outline.tebal !== undefined) {
          if (typeof m.outline.tebal !== 'number' || !isFinite(m.outline.tebal))
            error.push('outline.tebal harus angka');
          else {
            if (m.outline.tebal < 0 || m.outline.tebal > 10)
              error.push('outline.tebal di luar rentang 0..10');
            k.outline.tebal = jepit(m.outline.tebal, 0, 10);
          }
        }
        if (m.outline.warna !== undefined) {
          const w = normalisasiWarna(m.outline.warna);
          if (!w) error.push('outline.warna bukan warna hex sah');
          else { k.outline.warna = w; k.warna.outline = w; }
        }
      }
    }
    k.outline.warna = k.warna.outline;
    if (m.model !== undefined) {
      if (!m.model || typeof m.model !== 'object') error.push('model harus objek');
      else for (const kunci of Object.keys(MODEL)) {
        const v = m.model[kunci];
        if (v === undefined) continue;
        if (!MODEL[kunci].includes(v))
          error.push('model.' + kunci + ' tidak dikenal: ' + v +
            ' (pilihan: ' + MODEL[kunci].join(', ') + ')');
        else k.model[kunci] = v;
      }
    }
    if (m.ekspresiBawaan !== undefined) {
      if (typeof m.ekspresiBawaan !== 'string')
        error.push('ekspresiBawaan harus string');
      else k.ekspresiBawaan = m.ekspresiBawaan;
    }
    if (m.rig !== undefined) {
      if (!m.rig || typeof m.rig !== 'object' || Array.isArray(m.rig))
        error.push('rig harus objek');
      else for (const kunci of Object.keys(m.rig)) {
        if (!BAGIAN[kunci]) { error.push('rig.' + kunci + ' bukan bagian dikenal'); continue; }
        const r = m.rig[kunci] || {};
        const bersih = {};
        if (r.anchor !== undefined) {
          if (!Array.isArray(r.anchor) || r.anchor.length !== 2 ||
              r.anchor.some(x => typeof x !== 'number' || !isFinite(x)))
            error.push('rig.' + kunci + '.anchor harus [x,y] angka');
          else bersih.anchor = [r.anchor[0], r.anchor[1]];
        }
        if (r.ukuran !== undefined) {
          if (!Array.isArray(r.ukuran) || r.ukuran.length !== 2 ||
              r.ukuran.some(x => typeof x !== 'number' || !isFinite(x) || x <= 0))
            error.push('rig.' + kunci + '.ukuran harus [w,h] angka positif');
          else bersih.ukuran = [r.ukuran[0], r.ukuran[1]];
        }
        if (r.layer !== undefined) {
          if (typeof r.layer !== 'number' || !isFinite(r.layer))
            error.push('rig.' + kunci + '.layer harus angka');
          else bersih.layer = r.layer;
        }
        if (Object.keys(bersih).length) k.rig[kunci] = bersih;
      }
    }
    if (m.asetSVG !== undefined) {
      if (!m.asetSVG || typeof m.asetSVG !== 'object' || Array.isArray(m.asetSVG))
        error.push('asetSVG harus objek {bagian: stringSVG}');
      else for (const kunci of Object.keys(m.asetSVG)) {
        if (!BAGIAN[kunci]) { error.push('asetSVG.' + kunci + ' bukan bagian dikenal'); continue; }
        let v = m.asetSVG[kunci];
        if (v && typeof v === 'object' && typeof v.svg === 'string') v = v.svg;
        if (typeof v !== 'string' || !v.trim())
          error.push('asetSVG.' + kunci + ' harus string SVG tidak kosong');
        else if (v.length > 200000)
          error.push('asetSVG.' + kunci + ' terlalu besar (>200KB)');
        else k.asetSVG[kunci] = v;
      }
    }
    // asetGambar: PNG/dataURL per bagian (+ varian samping/belakang)
    const pasanganAngka = v => Array.isArray(v) && v.length === 2 &&
      v.every(x => typeof x === 'number' && isFinite(x));
    const entriGambar = (v, label, bolehArah) => {
      if (typeof v === 'string' && v.trim()) v = { src: v };
      if (!v || typeof v !== 'object' || typeof v.src !== 'string' ||
          !v.src.trim()) {
        error.push(label + ' harus {src} path/dataURL gambar');
        return null;
      }
      if (v.src.length > 4000000) {
        error.push(label + '.src terlalu besar (>4MB)');
        return null;
      }
      const e = { src: v.src };
      for (const kunci of ['ukuran', 'pivot', 'anchor']) {
        if (v[kunci] === undefined) continue;
        if (!pasanganAngka(v[kunci]) ||
            (kunci === 'ukuran' && v[kunci].some(x => x <= 0)))
          error.push(label + '.' + kunci + ' harus [x,y] angka');
        else e[kunci] = [v[kunci][0], v[kunci][1]];
      }
      if (bolehArah) for (const arah of ['samping', 'belakang']) {
        if (v[arah] === undefined) continue;
        const sub = entriGambar(v[arah], label + '.' + arah, false);
        if (sub) e[arah] = sub;
      }
      return e;
    };
    if (m.asetGambar !== undefined) {
      if (!m.asetGambar || typeof m.asetGambar !== 'object' ||
          Array.isArray(m.asetGambar))
        error.push('asetGambar harus objek {bagian: {src,ukuran,pivot}}');
      else for (const kunci of Object.keys(m.asetGambar)) {
        if (!BAGIAN[kunci]) {
          error.push('asetGambar.' + kunci + ' bukan bagian dikenal');
          continue;
        }
        const e = entriGambar(m.asetGambar[kunci], 'asetGambar.' + kunci, true);
        if (e) k.asetGambar[kunci] = e;
      }
    }
    if (m.asetGambarEkspresi !== undefined) {
      if (!m.asetGambarEkspresi || typeof m.asetGambarEkspresi !== 'object' ||
          Array.isArray(m.asetGambarEkspresi))
        error.push('asetGambarEkspresi harus objek {ekspresi: {src,...}}');
      else for (const kunci of Object.keys(m.asetGambarEkspresi)) {
        const e = entriGambar(m.asetGambarEkspresi[kunci],
          'asetGambarEkspresi.' + kunci, false);
        if (e) k.asetGambarEkspresi[normalisasiEkspresi(kunci)] = e;
      }
    }
    if (m.sembunyikanTanpaGambar !== undefined)
      k.sembunyikanTanpaGambar = !!m.sembunyikanTanpaGambar;
    if (typeof m.thumbnail === 'string' && m.thumbnail.length < 4000000)
      k.thumbnail = m.thumbnail; // pratinjau library (creator) ikut tersimpan
    return { sah: error.length === 0, error, karakter: k };
  }

  let penghitungId = 0;
  function idUnik(nama) {
    penghitungId++;
    return slug(nama) + '-' + Date.now().toString(36) + penghitungId.toString(36);
  }
  function buatKarakterBaru(nama, opsi) {
    opsi = opsi || {};
    const dasar = opsi.dari && PRESET[opsi.dari] ? salin(PRESET[opsi.dari]) : {};
    const hasil = validasiKarakter(Object.assign(dasar, {
      versi: VERSI_SCHEMA, nama: nama || dasar.nama || 'Karakter Baru',
    })).karakter;
    hasil.id = opsi.id ? slug(opsi.id) : idUnik(hasil.nama);
    return hasil;
  }
  function duplikatKarakter(karakter, namaBaru) {
    const v = validasiKarakter(karakter);
    const k = v.karakter || buatKarakterBaru(namaBaru);
    k.nama = namaBaru || (k.nama + ' Salinan');
    k.id = idUnik(k.nama);
    return k;
  }

  // ================= library CRUD murni + adapter localStorage =================
  // Semua fungsi CRUD murni atas array dan mengembalikan array BARU.
  function tambahKeLibrary(library, karakter) {
    const v = validasiKarakter(karakter);
    if (!v.karakter) throw new Error('karakter tidak sah: ' + v.error.join('; '));
    const lib = (library || []).filter(x => x && x.id !== v.karakter.id);
    lib.push(v.karakter);
    return lib;
  }
  function perbaruiDiLibrary(library, karakter) {
    return tambahKeLibrary(library, karakter);
  }
  function hapusDariLibrary(library, id) {
    return (library || []).filter(x => x && x.id !== id);
  }
  function cariDiLibrary(library, id) {
    return (library || []).find(x => x && x.id === id) || null;
  }
  function daftarLibrary(library) {
    return (library || []).map(x => ({ id: x.id, nama: x.nama }));
  }
  function penyimpananBawaan() {
    try {
      return (typeof localStorage !== 'undefined') ? localStorage : null;
    } catch (e) { return null; }
  }
  // muatLibrary(storage?) — storage bisa disuntik (uji); di Node tanpa
  // localStorage mengembalikan [] dan tidak crash.
  function muatLibrary(storage) {
    const s = storage || penyimpananBawaan();
    if (!s) return [];
    try {
      const mentah = s.getItem(KUNCI_LIBRARY);
      if (!mentah) return [];
      const arr = JSON.parse(mentah);
      if (!Array.isArray(arr)) return [];
      return arr.map(x => validasiKarakter(x).karakter).filter(Boolean);
    } catch (e) { return []; }
  }
  function simpanLibrary(library, storage) {
    const s = storage || penyimpananBawaan();
    if (!s) return false;
    try {
      s.setItem(KUNCI_LIBRARY, JSON.stringify(library || []));
      return true;
    } catch (e) { return false; }
  }

  // ================= IK dua sendi murni (bidang 2D) =================
  /*
   * ikDuaSendi2D(target, l1, l2, pole)
   * target {x,y} relatif sendi pangkal; x = arah hadap (depan), y = atas.
   * Anggota menggantung ke bawah saat sudut 0; sudut positif berayun ke +x.
   * pole +1: sendi tengah (lutut) menonjol ke +x; -1: siku ke -x.
   * -> { sudut1, sudut2, siku:{x,y}, ujung:{x,y}, tercapai, jarak }
   * sudut2 relatif terhadap segmen pertama (negatif = menekuk balik).
   * Di rig: rotation.z = flip*sudut (bidang layar) dan
   * rotation.x = -sudut (bidang sagital 3D).
   */
  function ikDuaSendi2D(target, l1, l2, pole) {
    l1 = Math.max(0.01, angka(l1, 0.5));
    l2 = Math.max(0.01, angka(l2, 0.5));
    pole = (pole == null || pole >= 0) ? 1 : -1;
    let tx = angka(target && target.x, 0), ty = angka(target && target.y, -l1 - l2);
    let d = Math.hypot(tx, ty);
    const maks = l1 + l2, min = Math.abs(l1 - l2) + 1e-6;
    const tercapai = d <= maks + 1e-9 && d >= Math.abs(l1 - l2) - 1e-9;
    if (d > maks) { tx *= maks / d; ty *= maks / d; d = maks; }
    if (d < min) {
      if (d < 1e-9) { tx = 0; ty = -min; }
      else { tx *= min / d; ty *= min / d; }
      d = min;
    }
    const arahTarget = Math.atan2(tx, -ty); // 0 = lurus ke bawah
    const cosAlpha = jepit((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const sudut1 = arahTarget + pole * Math.acos(cosAlpha);
    const cosBeta = jepit((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1);
    const sudut2 = -pole * (Math.PI - Math.acos(cosBeta));
    const siku = { x: Math.sin(sudut1) * l1, y: -Math.cos(sudut1) * l1 };
    const a2 = sudut1 + sudut2;
    const ujung = { x: siku.x + Math.sin(a2) * l2, y: siku.y - Math.cos(a2) * l2 };
    return { sudut1, sudut2, siku, ujung, tercapai, jarak: d };
  }

  // ================= gait murni (anti foot-sliding) =================
  // Panjang langkah (satu langkah, heel-strike ke heel-strike kaki sama
  // adalah 2x ini per siklus) diturunkan dari kecepatan root.
  function panjangLangkah2D(kecepatan) {
    const v = Math.abs(angka(kecepatan, 0));
    return jepit(0.36 + 0.21 * v, 0.45, 1.15);
  }
  /*
   * targetKaki2D(faseJarak, kecepatan, sisi) -> {x, y, stance, fase, panjangLangkah}
   * faseJarak: jarak tempuh kumulatif root (satuan dunia) — fase langkah
   * dari JARAK, bukan waktu. x = posisi kaki relatif root (depan +),
   * y = tinggi di atas tanah. Selama stance, x bergerak mundur linear
   * terhadap jarak dengan dx/djarak = -1 persis, jadi kecepatan kaki
   * relatif root = -kecepatan root (kaki diam terhadap tanah: anti
   * foot-sliding terukur). Swing: busur halus dari belakang ke depan.
   * sisi -1 = kaki kiri, +1 = kaki kanan (offset fase setengah siklus).
   */
  function targetKaki2D(faseJarak, kecepatan, sisi) {
    const v = Math.abs(angka(kecepatan, 0));
    const L = panjangLangkah2D(v);
    const siklus = 2 * L;
    const lari = v > 2.3;
    const rasioStance = lari ? 0.42 : 0.62;
    let u = ((angka(faseJarak, 0) / siklus) + (sisi > 0 ? 0.5 : 0)) % 1;
    if (u < 0) u += 1;
    const rentang = siklus * rasioStance; // jarak root selama stance
    let x, y, stance;
    if (u < rasioStance) {
      const p = u / rasioStance;
      x = (0.5 - p) * rentang;
      y = 0; stance = true;
    } else {
      const p = (u - rasioStance) / (1 - rasioStance);
      x = (-0.5 + halus(p)) * rentang;
      y = Math.sin(p * Math.PI) * (lari ? 0.34 : 0.17);
      stance = false;
    }
    return { x, y, stance, fase: u, panjangLangkah: L };
  }

  // ================= SVG per bagian =================
  // Placeholder warna diganti substitusiWarna(); svgBagian() mengembalikan
  // SVG final. opsi.mentah=true mengembalikan versi placeholder (untuk
  // contoh aset user). keadaanWajah: parameter ekspresi terkuantisasi +
  // {arah:'depan'|'belakang'} untuk rambut/aksesori belakang.
  const PLACEHOLDER = ['kulit', 'rambut', 'pakaian', 'celana', 'aksesori', 'outline'];
  function substitusiWarna(svg, karakter) {
    const w = (karakter && karakter.warna) || WARNA_BAWAAN;
    let hasil = String(svg);
    for (const kunci of PLACEHOLDER) {
      const warna = normalisasiWarna(w[kunci]) || WARNA_BAWAAN[kunci];
      hasil = hasil.split('{{' + kunci + '}}').join(warna);
    }
    return hasil;
  }
  const r1 = v => Math.round(v * 10) / 10;
  function bungkusSVG(bagian, isi, karakter) {
    const u = BAGIAN[bagian].ukuran;
    const H = Math.round(100 * u[1] / u[0]);
    const px = Math.max(64, Math.round(u[0] * 320));
    const py = Math.max(64, Math.round(u[1] * 320));
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 ' + H +
      '" width="' + px + '" height="' + py + '">' + isi + '</svg>';
  }
  function garis(karakter) { // atribut outline bersama
    const tebal = karakter && karakter.outline ? angka(karakter.outline.tebal, 3.2) : 3.2;
    return ' stroke="{{outline}}" stroke-width="' + r1(tebal) +
      '" stroke-linejoin="round" stroke-linecap="round"';
  }
  // --- pembangun isi SVG per bagian (koordinat viewBox 100 x H) ---
  function isiKepala(k, w, H) {
    const g = garis(k);
    return '<circle cx="6" cy="' + r1(H * 0.54) + '" r="7" fill="{{kulit}}"' + g + '/>' +
      '<circle cx="94" cy="' + r1(H * 0.54) + '" r="7" fill="{{kulit}}"' + g + '/>' +
      '<ellipse cx="50" cy="' + r1(H / 2) + '" rx="45" ry="' + r1(H / 2 - 3) +
      '" fill="{{kulit}}"' + g + '/>' +
      '<ellipse cx="50" cy="' + r1(H * 0.86) + '" rx="30" ry="' + r1(H * 0.12) +
      '" fill="#000" opacity="0.06"/>';
  }
  function isiRambut(k, w, H) {
    const g = garis(k), model = k.model.rambut, belakang = w.arah === 'belakang';
    const cap = '<path d="M6 ' + r1(H * 0.52) + ' Q4 ' + r1(H * 0.06) + ' 50 ' +
      r1(H * 0.03) + ' Q96 ' + r1(H * 0.06) + ' 94 ' + r1(H * 0.52) +
      ' L86 ' + r1(H * 0.34) + ' Q72 ' + r1(H * 0.20) + ' 58 ' + r1(H * 0.30) +
      ' Q46 ' + r1(H * 0.16) + ' 32 ' + r1(H * 0.30) + ' Q18 ' + r1(H * 0.20) +
      ' 14 ' + r1(H * 0.34) + ' Z" fill="{{rambut}}"' + g + '/>';
    if (belakang) {
      if (model === 'botak')
        return '<ellipse cx="50" cy="' + r1(H / 2) + '" rx="45" ry="' +
          r1(H / 2 - 3) + '" fill="{{kulit}}"' + g + '/>';
      if (model === 'helm' || model === 'topi' || model === 'hijab')
        return isiPenutupKepala(k, w, H, true);
      const panjang = model === 'panjang' ? 0.99 : 0.88;
      return '<path d="M6 ' + r1(H * panjang) + ' Q2 ' + r1(H * 0.05) + ' 50 ' +
        r1(H * 0.02) + ' Q98 ' + r1(H * 0.05) + ' 94 ' + r1(H * panjang) +
        ' Q72 ' + r1(H * (panjang - 0.07)) + ' 50 ' + r1(H * panjang) +
        ' Q28 ' + r1(H * (panjang - 0.07)) + ' 6 ' + r1(H * panjang) +
        ' Z" fill="{{rambut}}"' + g + '/>' +
        '<path d="M50 ' + r1(H * 0.06) + ' L50 ' + r1(H * 0.8) +
        '" stroke="#000" stroke-width="2" opacity="0.15"/>';
    }
    switch (model) {
      case 'botak':
        return '<path d="M30 ' + r1(H * 0.16) + ' Q44 ' + r1(H * 0.07) + ' 58 ' +
          r1(H * 0.10) + '" fill="none" stroke="#fff" stroke-width="4" ' +
          'stroke-linecap="round" opacity="0.55"/>';
      case 'panjang':
        return '<path d="M8 ' + r1(H * 0.98) + ' Q0 ' + r1(H * 0.10) + ' 50 ' +
          r1(H * 0.03) + ' Q100 ' + r1(H * 0.10) + ' 92 ' + r1(H * 0.98) +
          ' L78 ' + r1(H * 0.98) + ' Q84 ' + r1(H * 0.45) + ' 80 ' + r1(H * 0.30) +
          ' Q64 ' + r1(H * 0.17) + ' 50 ' + r1(H * 0.24) + ' Q36 ' + r1(H * 0.17) +
          ' 20 ' + r1(H * 0.30) + ' Q16 ' + r1(H * 0.45) + ' 22 ' + r1(H * 0.98) +
          ' Z" fill="{{rambut}}"' + g + '/>';
      case 'kuncir':
        return '<ellipse cx="90" cy="' + r1(H * 0.62) + '" rx="13" ry="' +
          r1(H * 0.34) + '" fill="{{rambut}}"' + g + '/>' + cap +
          '<circle cx="84" cy="' + r1(H * 0.30) + '" r="7" fill="{{aksesori}}"' + g + '/>';
      case 'helm': case 'topi': case 'hijab':
        return isiPenutupKepala(k, w, H, false);
      default: return cap; // pendek
    }
  }
  function isiPenutupKepala(k, w, H, belakang) {
    const g = garis(k), model = k.model.rambut;
    if (model === 'hijab') {
      if (belakang)
        return '<path d="M4 ' + H + ' Q0 ' + r1(H * 0.04) + ' 50 ' + r1(H * 0.02) +
          ' Q100 ' + r1(H * 0.04) + ' 96 ' + H + ' Z" fill="{{aksesori}}"' + g + '/>';
      return '<path d="M4 ' + H + ' Q0 ' + r1(H * 0.04) + ' 50 ' + r1(H * 0.02) +
        ' Q100 ' + r1(H * 0.04) + ' 96 ' + H + ' L80 ' + H + ' Q86 ' +
        r1(H * 0.30) + ' 50 ' + r1(H * 0.16) + ' Q14 ' + r1(H * 0.30) + ' 20 ' + H +
        ' Z" fill="{{aksesori}}"' + g + '/>';
    }
    if (model === 'topi') {
      const brim = belakang ? '' :
        '<ellipse cx="50" cy="' + r1(H * 0.34) + '" rx="47" ry="' + r1(H * 0.09) +
        '" fill="{{aksesori}}"' + g + '/>';
      return '<path d="M12 ' + r1(H * 0.36) + ' Q14 ' + r1(H * 0.04) + ' 50 ' +
        r1(H * 0.03) + ' Q86 ' + r1(H * 0.04) + ' 88 ' + r1(H * 0.36) +
        ' Z" fill="{{aksesori}}"' + g + '/>' + brim +
        '<circle cx="50" cy="' + r1(H * 0.05) + '" r="5" fill="{{pakaian}}"' + g + '/>';
    }
    // helm ojol: kubah + visor + tali dagu; belakang: kubah penuh + reflektor
    if (belakang)
      return '<path d="M5 ' + r1(H * 0.82) + ' Q2 ' + r1(H * 0.05) + ' 50 ' +
        r1(H * 0.02) + ' Q98 ' + r1(H * 0.05) + ' 95 ' + r1(H * 0.82) +
        ' Q50 ' + r1(H * 0.92) + ' 5 ' + r1(H * 0.82) +
        ' Z" fill="{{aksesori}}"' + g + '/>' +
        '<rect x="18" y="' + r1(H * 0.62) + '" width="64" height="' + r1(H * 0.09) +
        '" rx="4" fill="#f4f6f4" opacity="0.9"/>';
    return '<path d="M5 ' + r1(H * 0.55) + ' Q3 ' + r1(H * 0.05) + ' 50 ' +
      r1(H * 0.02) + ' Q97 ' + r1(H * 0.05) + ' 95 ' + r1(H * 0.55) +
      ' L84 ' + r1(H * 0.40) + ' Q50 ' + r1(H * 0.30) + ' 16 ' + r1(H * 0.40) +
      ' Z" fill="{{aksesori}}"' + g + '/>' +
      '<path d="M14 ' + r1(H * 0.42) + ' Q50 ' + r1(H * 0.30) + ' 86 ' +
      r1(H * 0.42) + ' L84 ' + r1(H * 0.52) + ' Q50 ' + r1(H * 0.41) + ' 16 ' +
      r1(H * 0.52) + ' Z" fill="#20303a" opacity="0.35"/>' +
      '<path d="M16 ' + r1(H * 0.52) + ' L30 ' + r1(H * 0.86) + ' M84 ' +
      r1(H * 0.52) + ' L70 ' + r1(H * 0.86) + '" stroke="{{outline}}" ' +
      'stroke-width="4" fill="none"/>' +
      '<rect x="20" y="' + r1(H * 0.13) + '" width="60" height="' + r1(H * 0.08) +
      '" rx="4" fill="#fff" opacity="0.35"/>';
  }
  function isiMata(k, w, H) {
    const g = garis(k);
    const buka = jepit(angka(w.mataBuka, 1), 0, 1.3);
    const px = jepit(angka(w.pupilX, 0), -1, 1) * 11;
    const py = jepit(angka(w.pupilY, 0), -1, 1) * 9;
    const cy = H * 0.42;
    let mata = '';
    if (buka < 0.14) { // mata tertutup / kedip: garis melengkung
      mata = '<path d="M16 ' + r1(cy) + ' Q50 ' + r1(cy + 13) + ' 84 ' + r1(cy) +
        '" fill="none" stroke="{{outline}}" stroke-width="6" stroke-linecap="round"/>';
    } else {
      const ry = Math.max(4, H * 0.30 * Math.min(1, buka));
      const rx = k.model.mata === 'sipit' ? 40 : k.model.mata === 'oval' ? 30 : 34;
      if (k.model.mata === 'kotak') {
        mata = '<rect x="18" y="' + r1(cy - ry) + '" width="64" height="' +
          r1(ry * 2) + '" rx="10" fill="#fff"' + g + '/>' +
          '<rect x="' + r1(50 + px - 11) + '" y="' + r1(cy + py - 13) +
          '" width="22" height="26" rx="4" fill="{{outline}}"/>' +
          '<rect x="' + r1(50 + px - 7) + '" y="' + r1(cy + py - 9) +
          '" width="7" height="7" fill="#fff"/>';
      } else {
        const ryMata = k.model.mata === 'sipit' ? ry * 0.55 : ry;
        mata = '<ellipse cx="50" cy="' + r1(cy) + '" rx="' + rx + '" ry="' +
          r1(ryMata) + '" fill="#fff"' + g + '/>' +
          '<circle cx="' + r1(50 + px) + '" cy="' + r1(cy + py) + '" r="' +
          r1(13 * Math.min(1, 0.4 + buka * 0.6)) + '" fill="{{outline}}"/>' +
          '<circle cx="' + r1(45 + px) + '" cy="' + r1(cy + py - 5) +
          '" r="4.5" fill="#fff"/>';
        if (buka < 0.75) // kelopak turun (mengantuk/sedih)
          mata += '<path d="M' + (50 - rx) + ' ' + r1(cy - ryMata * 0.4) +
            ' Q50 ' + r1(cy - ryMata * 1.15) + ' ' + (50 + rx) + ' ' +
            r1(cy - ryMata * 0.4) + '" fill="none" stroke="{{outline}}" ' +
            'stroke-width="5" stroke-linecap="round"/>';
      }
    }
    const air = jepit(angka(w.airMata, 0), 0, 1);
    if (air > 0.04) {
      mata += '<path d="M50 ' + r1(cy + H * 0.22) + ' q9 ' + r1(H * 0.16) +
        ' 0 ' + r1(H * 0.24) + ' q-9 -' + r1(H * 0.08) + ' 0 -' + r1(H * 0.24) +
        '" fill="#42a5f5" opacity="' + r1(0.35 + air * 0.6) + '"/>';
      if (air > 0.6)
        mata += '<rect x="44" y="' + r1(cy + H * 0.18) + '" width="12" height="' +
          r1(H * 0.34) + '" rx="6" fill="#42a5f5" opacity="0.55"/>';
    }
    return mata;
  }
  function isiAlis(k, w, H, sisi) {
    const y = H * 0.52 - jepit(angka(w.alisY, 0), -1, 1.2) * H * 0.30;
    const miring = jepit(angka(w.alisMiring, 0), -1, 1);
    // ujung dalam: browL (sisi +1) di x kecil; browR di x besar
    const dalam = sisi > 0 ? 12 : 88, luar = sisi > 0 ? 88 : 12;
    const yDalam = y + miring * H * 0.34, yLuar = y - miring * H * 0.10;
    const tebal = { lengkung: 8, lurus: 7, tebal: 13, tipis: 4 }[k.model.alis] || 8;
    const lengkung = k.model.alis === 'lurus' ? 0 : H * 0.16;
    return '<path d="M' + dalam + ' ' + r1(yDalam) + ' Q50 ' +
      r1(Math.min(yDalam, yLuar) - lengkung) + ' ' + luar + ' ' + r1(yLuar) +
      '" fill="none" stroke="{{rambut}}" stroke-width="' + tebal +
      '" stroke-linecap="round"/>';
  }
  function isiMulut(k, w, H) {
    const bentuk = MULUT.includes(w.mulutBentuk) ? w.mulutBentuk : 'rest';
    const buka = jepit(angka(w.mulutBuka, 0), 0, 1);
    const skala = { standar: 1, kecil: 0.72, lebar: 1.25 }[k.model.mulut] || 1;
    const cx = 50, cy = H * 0.46, W = 34 * skala;
    const garisMulut = 'fill="none" stroke="#7a3b2e" stroke-width="6" stroke-linecap="round"';
    const rongga = '#6e2a24', lidah = '#ef7d90';
    switch (bentuk) {
      case 'closed':
        return '<path d="M' + r1(cx - W * 0.8) + ' ' + r1(cy) + ' L' +
          r1(cx + W * 0.8) + ' ' + r1(cy) + '" ' + garisMulut + '/>';
      case 'smile':
        return '<path d="M' + r1(cx - W) + ' ' + r1(cy - 6) + ' Q' + cx + ' ' +
          r1(cy + H * 0.30) + ' ' + r1(cx + W) + ' ' + r1(cy - 6) + '" ' +
          garisMulut + '/>';
      case 'frown':
        return '<path d="M' + r1(cx - W * 0.85) + ' ' + r1(cy + 10) + ' Q' + cx +
          ' ' + r1(cy - H * 0.26) + ' ' + r1(cx + W * 0.85) + ' ' + r1(cy + 10) +
          '" ' + garisMulut + '/>';
      case 'small': {
        const ry = 5 + buka * H * 0.16;
        return '<ellipse cx="' + cx + '" cy="' + r1(cy + 4) + '" rx="' +
          r1(W * 0.42) + '" ry="' + r1(ry) + '" fill="' + rongga + '"/>';
      }
      case 'round': {
        const r = (9 + buka * 15) * skala;
        return '<circle cx="' + cx + '" cy="' + r1(cy + 4) + '" r="' + r1(r) +
          '" fill="' + rongga + '"/><ellipse cx="' + cx + '" cy="' +
          r1(cy + 4 + r * 0.45) + '" rx="' + r1(r * 0.55) + '" ry="' +
          r1(r * 0.35) + '" fill="' + lidah + '"/>';
      }
      case 'teeth': {
        const h = H * (0.30 + buka * 0.28);
        let gigi = '<rect x="' + r1(cx - W) + '" y="' + r1(cy - h / 2) +
          '" width="' + r1(W * 2) + '" height="' + r1(h) + '" rx="9" fill="#fff" ' +
          'stroke="#7a3b2e" stroke-width="5"/>';
        for (const fx of [-0.5, 0, 0.5])
          gigi += '<path d="M' + r1(cx + W * fx) + ' ' + r1(cy - h / 2 + 3) +
            ' L' + r1(cx + W * fx) + ' ' + r1(cy + h / 2 - 3) +
            '" stroke="#c9b8a8" stroke-width="3"/>';
        gigi += '<path d="M' + r1(cx - W + 3) + ' ' + r1(cy) + ' L' +
          r1(cx + W - 3) + ' ' + r1(cy) + '" stroke="#c9b8a8" stroke-width="3"/>';
        return gigi;
      }
      case 'open': case 'wide': {
        const rx = W * (bentuk === 'wide' ? 1.05 : 0.78);
        const ry = H * (0.10 + buka * (bentuk === 'wide' ? 0.34 : 0.30));
        let s = '<ellipse cx="' + cx + '" cy="' + r1(cy + ry * 0.35) + '" rx="' +
          r1(rx) + '" ry="' + r1(ry) + '" fill="' + rongga + '"/>' +
          '<ellipse cx="' + cx + '" cy="' + r1(cy + ry * 0.85) + '" rx="' +
          r1(rx * 0.55) + '" ry="' + r1(ry * 0.42) + '" fill="' + lidah + '"/>';
        if (bentuk === 'wide')
          s += '<path d="M' + r1(cx - rx * 0.85) + ' ' + r1(cy - ry * 0.45) +
            ' Q' + cx + ' ' + r1(cy - ry * 0.05) + ' ' + r1(cx + rx * 0.85) + ' ' +
            r1(cy - ry * 0.45) + ' L' + r1(cx + rx * 0.8) + ' ' +
            r1(cy - ry * 0.05) + ' Q' + cx + ' ' + r1(cy + ry * 0.3) + ' ' +
            r1(cx - rx * 0.8) + ' ' + r1(cy - ry * 0.05) + ' Z" fill="#fff"/>';
        return s;
      }
      default: // rest
        return '<path d="M' + r1(cx - W * 0.7) + ' ' + r1(cy) + ' Q' + cx + ' ' +
          r1(cy + H * 0.13) + ' ' + r1(cx + W * 0.7) + ' ' + r1(cy) + '" ' +
          garisMulut + '/>';
    }
  }
  function isiHidung(k, w, H) {
    const rona = jepit(angka(w.rona, 0), 0, 1);
    let s = '';
    if (rona > 0.03)
      s += '<ellipse cx="14" cy="' + r1(H * 0.66) + '" rx="13" ry="' +
        r1(H * 0.17) + '" fill="#f48fb1" opacity="' + r1(rona * 0.75) + '"/>' +
        '<ellipse cx="86" cy="' + r1(H * 0.66) + '" rx="13" ry="' +
        r1(H * 0.17) + '" fill="#f48fb1" opacity="' + r1(rona * 0.75) + '"/>';
    s += '<path d="M50 ' + r1(H * 0.30) + ' Q56 ' + r1(H * 0.48) + ' 47 ' +
      r1(H * 0.54) + '" fill="none" stroke="#b07a52" stroke-width="4.5" ' +
      'stroke-linecap="round"/>';
    return s;
  }
  function isiLeher(k, w, H) {
    return '<rect x="31" y="2" width="38" height="' + (H - 4) +
      '" rx="9" fill="{{kulit}}"' + garis(k) + '/>' +
      '<rect x="31" y="2" width="38" height="' + r1(H * 0.34) +
      '" fill="#000" opacity="0.14"/>';
  }
  function bentukBadan(H) {
    return 'M22 ' + r1(H * 0.06) + ' Q50 ' + r1(H * -0.02) + ' 78 ' + r1(H * 0.06) +
      ' L88 ' + r1(H * 0.30) + ' L84 ' + r1(H * 0.97) + ' L16 ' + r1(H * 0.97) +
      ' L12 ' + r1(H * 0.30) + ' Z';
  }
  function isiTorso(k, w, H) {
    const g = garis(k);
    return '<path d="' + bentukBadan(H) + '" fill="{{pakaian}}"' + g + '/>' +
      // celana/pinggul di bagian bawah torso
      '<path d="M15 ' + r1(H * 0.80) + ' L85 ' + r1(H * 0.80) + ' L84 ' +
      r1(H * 0.97) + ' L16 ' + r1(H * 0.97) + ' Z" fill="{{celana}}"/>' +
      '<path d="M15 ' + r1(H * 0.80) + ' L85 ' + r1(H * 0.80) +
      '" stroke="{{outline}}" stroke-width="3"/>' +
      '<path d="M74 ' + r1(H * 0.08) + ' L82 ' + r1(H * 0.32) + ' L79 ' +
      r1(H * 0.78) + ' L70 ' + r1(H * 0.78) + ' Z" fill="#000" opacity="0.08"/>';
  }
  function isiPakaian(k, w, H) {
    const g = garis(k), model = k.model.pakaian;
    if (model === 'seragam')
      return '<path d="M34 ' + r1(H * 0.02) + ' L50 ' + r1(H * 0.16) + ' L66 ' +
        r1(H * 0.02) + ' L60 ' + r1(H * 0.20) + ' L50 ' + r1(H * 0.10) + ' L40 ' +
        r1(H * 0.20) + ' Z" fill="{{aksesori}}"' + g + '/>' + // kerah
        '<path d="M46 ' + r1(H * 0.14) + ' L54 ' + r1(H * 0.14) + ' L52 ' +
        r1(H * 0.42) + ' L50 ' + r1(H * 0.50) + ' L48 ' + r1(H * 0.42) +
        ' Z" fill="{{aksesori}}"' + g + '/>' + // dasi
        '<rect x="62" y="' + r1(H * 0.34) + '" width="15" height="' +
        r1(H * 0.13) + '" rx="2" fill="#fff" opacity="0.55" stroke="{{outline}}" ' +
        'stroke-width="2"/>' + // saku
        '<path d="M16 ' + r1(H * 0.74) + ' L84 ' + r1(H * 0.74) +
        '" stroke="#000" stroke-width="2" opacity="0.12"/>';
    if (model === 'jaket')
      return '<path d="M50 ' + r1(H * 0.04) + ' L50 ' + r1(H * 0.79) +
        '" stroke="{{outline}}" stroke-width="4"/>' + // resleting
        '<rect x="15" y="' + r1(H * 0.40) + '" width="70" height="' +
        r1(H * 0.07) + '" fill="#e8f2e8" opacity="0.85"/>' + // garis reflektor
        '<rect x="15" y="' + r1(H * 0.58) + '" width="70" height="' +
        r1(H * 0.07) + '" fill="#e8f2e8" opacity="0.85"/>' +
        '<path d="M32 ' + r1(H * 0.02) + ' Q50 ' + r1(H * 0.12) + ' 68 ' +
        r1(H * 0.02) + ' L64 ' + r1(H * 0.14) + ' Q50 ' + r1(H * 0.20) + ' 36 ' +
        r1(H * 0.14) + ' Z" fill="#000" opacity="0.18"/>' + // kerah jaket
        '<circle cx="50" cy="' + r1(H * 0.24) + '" r="8" fill="#fff" opacity="0.9"/>';
    if (model === 'kemeja') {
      let s = '<path d="M36 ' + r1(H * 0.02) + ' L50 ' + r1(H * 0.15) + ' L64 ' +
        r1(H * 0.02) + ' L58 ' + r1(H * 0.18) + ' L50 ' + r1(H * 0.09) + ' L42 ' +
        r1(H * 0.18) + ' Z" fill="#000" opacity="0.14"/>' +
        '<path d="M50 ' + r1(H * 0.15) + ' L50 ' + r1(H * 0.79) +
        '" stroke="#000" stroke-width="2.5" opacity="0.25"/>';
      for (let i = 0; i < 4; i++)
        s += '<circle cx="50" cy="' + r1(H * (0.26 + i * 0.14)) +
          '" r="3.2" fill="{{outline}}"/>';
      return s;
    }
    // kaos: garis motif + kerah bulat
    return '<path d="M36 ' + r1(H * 0.01) + ' Q50 ' + r1(H * 0.13) + ' 64 ' +
      r1(H * 0.01) + ' L60 ' + r1(H * 0.10) + ' Q50 ' + r1(H * 0.18) + ' 40 ' +
      r1(H * 0.10) + ' Z" fill="#000" opacity="0.16"/>' +
      '<rect x="14" y="' + r1(H * 0.44) + '" width="72" height="' + r1(H * 0.10) +
      '" fill="{{aksesori}}" opacity="0.9"/>';
  }
  function isiLenganAtas(k, w, H) {
    const g = garis(k);
    const lenganPanjang = k.model.pakaian === 'jaket' || k.model.pakaian === 'kemeja';
    const batasLengan = lenganPanjang ? 0.97 : 0.52;
    return '<path d="M18 4 Q50 -4 82 4 L76 ' + r1(H * 0.97) + ' Q50 ' +
      r1(H * 1.02) + ' 24 ' + r1(H * 0.97) + ' Z" fill="{{kulit}}"' + g + '/>' +
      '<path d="M18 4 Q50 -4 82 4 L79 ' + r1(H * batasLengan) + ' L21 ' +
      r1(H * batasLengan) + ' Z" fill="{{pakaian}}"/>' +
      '<path d="M21 ' + r1(H * batasLengan) + ' L79 ' + r1(H * batasLengan) +
      '" stroke="{{outline}}" stroke-width="3"/>';
  }
  function isiLenganBawah(k, w, H) {
    const g = garis(k);
    const lenganPanjang = k.model.pakaian === 'jaket' || k.model.pakaian === 'kemeja';
    let s = '<path d="M22 3 Q50 -3 78 3 L72 ' + r1(H * 0.97) + ' Q50 ' +
      r1(H * 1.02) + ' 28 ' + r1(H * 0.97) + ' Z" fill="' +
      (lenganPanjang ? '{{pakaian}}' : '{{kulit}}') + '"' + g + '/>';
    if (lenganPanjang)
      s += '<rect x="27" y="' + r1(H * 0.84) + '" width="46" height="' +
        r1(H * 0.09) + '" fill="#000" opacity="0.15"/>';
    return s;
  }
  function isiTangan(k, w, H, sisi) {
    const g = garis(k);
    const jempolX = sisi > 0 ? 16 : 84; // jempol sisi dalam
    return '<ellipse cx="' + jempolX + '" cy="' + r1(H * 0.52) + '" rx="15" ry="' +
      r1(H * 0.20) + '" fill="{{kulit}}"' + g + '/>' +
      '<ellipse cx="50" cy="' + r1(H * 0.55) + '" rx="34" ry="' + r1(H * 0.42) +
      '" fill="{{kulit}}"' + g + '/>' +
      '<path d="M36 ' + r1(H * 0.78) + ' L36 ' + r1(H * 0.92) + ' M50 ' +
      r1(H * 0.82) + ' L50 ' + r1(H * 0.96) + ' M64 ' + r1(H * 0.78) + ' L64 ' +
      r1(H * 0.92) + '" stroke="#b07a52" stroke-width="3.5" stroke-linecap="round"/>';
  }
  function isiKakiAtas(k, w, H) {
    const g = garis(k);
    if (k.model.celana === 'rok')
      return '<path d="M20 2 L80 2 L96 ' + r1(H * 0.72) + ' Q50 ' + r1(H * 0.84) +
        ' 4 ' + r1(H * 0.72) + ' Z" fill="{{celana}}"' + g + '/>' +
        '<path d="M34 ' + r1(H * 0.66) + ' L38 ' + r1(H * 0.97) + ' L62 ' +
        r1(H * 0.97) + ' L66 ' + r1(H * 0.66) + ' Z" fill="{{kulit}}"' + g + '/>';
    return '<path d="M14 2 L86 2 L80 ' + r1(H * 0.97) + ' Q50 ' + r1(H * 1.02) +
      ' 20 ' + r1(H * 0.97) + ' Z" fill="{{celana}}"' + g + '/>' +
      '<path d="M24 ' + r1(H * 0.10) + ' Q40 ' + r1(H * 0.22) + ' 38 ' +
      r1(H * 0.34) + '" fill="none" stroke="#000" stroke-width="3" opacity="0.2"/>';
  }
  function isiKakiBawah(k, w, H) {
    const g = garis(k);
    if (k.model.celana === 'panjang')
      return '<path d="M18 3 L82 3 L76 ' + r1(H * 0.97) + ' Q50 ' + r1(H * 1.02) +
        ' 24 ' + r1(H * 0.97) + ' Z" fill="{{celana}}"' + g + '/>' +
        '<rect x="24" y="' + r1(H * 0.86) + '" width="52" height="' +
        r1(H * 0.08) + '" fill="#000" opacity="0.15"/>';
    // celana pendek / rok: betis kulit + kaos kaki
    return '<path d="M22 3 L78 3 L72 ' + r1(H * 0.97) + ' Q50 ' + r1(H * 1.02) +
      ' 28 ' + r1(H * 0.97) + ' Z" fill="{{kulit}}"' + g + '/>' +
      '<path d="M26 ' + r1(H * 0.72) + ' L74 ' + r1(H * 0.72) + ' L72 ' +
      r1(H * 0.97) + ' Q50 ' + r1(H * 1.02) + ' 28 ' + r1(H * 0.97) +
      ' Z" fill="#f7f7f2"/>' +
      '<path d="M26 ' + r1(H * 0.72) + ' L74 ' + r1(H * 0.72) +
      '" stroke="{{aksesori}}" stroke-width="5"/>';
  }
  function isiSepatu(k, w, H) {
    const g = garis(k);
    // ujung sepatu ke +x (arah hadap saat profil; flip membaliknya)
    return '<path d="M14 ' + r1(H * 0.18) + ' L52 ' + r1(H * 0.18) + ' Q88 ' +
      r1(H * 0.30) + ' 92 ' + r1(H * 0.62) + ' L92 ' + r1(H * 0.78) + ' L10 ' +
      r1(H * 0.78) + ' Q8 ' + r1(H * 0.40) + ' 14 ' + r1(H * 0.18) +
      ' Z" fill="{{outline}}"' + g + '/>' +
      '<rect x="8" y="' + r1(H * 0.78) + '" width="86" height="' + r1(H * 0.16) +
      '" rx="5" fill="#f0ede6"' + g + '/>' +
      '<path d="M30 ' + r1(H * 0.34) + ' L56 ' + r1(H * 0.34) + ' M30 ' +
      r1(H * 0.48) + ' L60 ' + r1(H * 0.48) + '" stroke="#f0ede6" ' +
      'stroke-width="5" stroke-linecap="round"/>';
  }
  function isiAksesori(k, w, H) {
    const g = garis(k), model = k.model.aksesori;
    if (model === 'tidak-ada') return '';
    if (model === 'box')
      return '<rect x="6" y="' + r1(H * 0.10) + '" width="88" height="' +
        r1(H * 0.78) + '" rx="12" fill="{{aksesori}}"' + g + '/>' +
        '<rect x="6" y="' + r1(H * 0.40) + '" width="88" height="' + r1(H * 0.13) +
        '" fill="#f4f6f4" opacity="0.92"/>' +
        '<circle cx="50" cy="' + r1(H * 0.27) + '" r="11" fill="#fff" opacity="0.95"/>' +
        '<path d="M34 ' + r1(H * 0.10) + ' Q50 ' + r1(H * -0.02) + ' 66 ' +
        r1(H * 0.10) + '" fill="none" stroke="{{outline}}" stroke-width="5"/>';
    // tas / ransel sekolah
    return '<rect x="10" y="' + r1(H * 0.14) + '" width="80" height="' +
      r1(H * 0.74) + '" rx="16" fill="{{aksesori}}"' + g + '/>' +
      '<path d="M10 ' + r1(H * 0.40) + ' Q50 ' + r1(H * 0.52) + ' 90 ' +
      r1(H * 0.40) + ' L90 ' + r1(H * 0.88) + ' Q50 ' + r1(H * 0.94) + ' 10 ' +
      r1(H * 0.88) + ' Z" fill="#000" opacity="0.14"/>' +
      '<rect x="30" y="' + r1(H * 0.58) + '" width="40" height="' + r1(H * 0.24) +
      '" rx="8" fill="#fff" opacity="0.28" stroke="{{outline}}" stroke-width="2.5"/>' +
      '<path d="M36 ' + r1(H * 0.14) + ' Q50 ' + r1(H * 0.0) + ' 64 ' +
      r1(H * 0.14) + '" fill="none" stroke="{{outline}}" stroke-width="5"/>';
  }
  const PEMBUAT_SVG = {
    head: isiKepala, hair: isiRambut, nose: isiHidung, neck: isiLeher,
    torso: isiTorso, clothing: isiPakaian, accessory: isiAksesori,
    eyeL: isiMata, eyeR: isiMata,
    browL: (k, w, H) => isiAlis(k, w, H, 1),
    browR: (k, w, H) => isiAlis(k, w, H, -1),
    mouth: isiMulut,
    armUpperL: isiLenganAtas, armUpperR: isiLenganAtas,
    armLowerL: isiLenganBawah, armLowerR: isiLenganBawah,
    handL: (k, w, H) => isiTangan(k, w, H, 1),
    handR: (k, w, H) => isiTangan(k, w, H, -1),
    legUpperL: isiKakiAtas, legUpperR: isiKakiAtas,
    legLowerL: isiKakiBawah, legLowerR: isiKakiBawah,
    feetL: isiSepatu, feetR: isiSepatu,
  };
  /*
   * svgBagian(bagian, karakter, keadaanWajah, opsi) -> string SVG final.
   * Bila karakter.asetSVG[bagian] ada (aset user), itu yang dipakai dengan
   * substitusi placeholder warna. opsi.mentah=true: placeholder tidak
   * disubstitusi (untuk menulis contoh aset). keadaanWajah opsional:
   * parameter ekspresi + {arah}. Karakter tidak sah -> dinormalisasi.
   */
  function svgBagian(bagian, karakter, keadaanWajah, opsi) {
    if (!BAGIAN[bagian]) throw new Error('bagian tidak dikenal: ' + bagian);
    const k = validasiKarakter(karakter || {}).karakter;
    const w = keadaanWajah || {};
    let svg;
    const asetUser = k.asetSVG && k.asetSVG[bagian];
    if (asetUser) {
      svg = asetUser.includes('<svg') ? asetUser
        : bungkusSVG(bagian, asetUser, k);
    } else {
      const u = BAGIAN[bagian].ukuran;
      const H = Math.round(100 * u[1] / u[0]);
      svg = bungkusSVG(bagian, PEMBUAT_SVG[bagian](k, w, H), k);
    }
    return (opsi && opsi.mentah) ? svg : substitusiWarna(svg, k);
  }

  // ================= gesture & postur (target pose prosedural) =================
  // Pose internal: swing + = anggota berayun ke depan, abd + = membuka ke
  // luar, siku + = lengan bawah menekuk ke depan/atas, lutut + = betis ke
  // belakang. Semua radian, amplitudo dijaga wajar (tangan tidak lebay).
  const POSTUR = ['berdiri', 'duduk', 'duduk-lantai', 'duduk-sila',
    'duduk-selonjor', 'jongkok', 'setengah-berdiri', 'bersandar',
    'bersandar-dinding', 'membungkuk', 'berlutut', 'tiduran',
    'berbaring-miring', 'berbaring-tengkurap', 'berdiri-satu-kaki',
    'sedih', 'duduk-sedih'];
  const DURASI_GESTURE = {
    'lambai': 1.6, 'lambai-pelan': 2.6, 'lambai-dua-tangan': 2.2,
    'menunjuk': 2.0, 'menunjuk-langit': 2.4, 'angguk': 1.5,
    'angguk-lemah': 2.2, 'geleng': 1.6, 'geleng-pelan': 2.6,
    'geleng-keras': 1.6, 'usap-air-mata': 3.2, 'tutup-wajah': 3.6,
    'pegang-dada': 3.4, 'usap-dada': 3.4, 'tangan-di-pipi': 3.4,
    'angkat-bahu': 1.8, 'tepuk-bahu': 1.8, 'serahkan': 2.4, 'ambil': 2.2,
    'ambil-gelas': 2.4, 'garuk-kepala': 2.8, 'menengadah': 3.6,
    'tunduk': 3.4, 'lompat': 0.9, 'acung-jempol': 1.8, 'jempol-dua': 2.0,
    'tepuk-tangan': 2.0, 'makan': 3.0, 'minum': 2.6, 'menyapu': 3.2,
    'mengepel': 3.2, 'mencuci': 3.0, 'memasak': 3.2,
    'mengangkat-barang': 2.6, 'berhitung-uang': 3.0, 'menimbang': 2.8,
    'memotong': 2.8, 'menjahit': 3.2, 'menyiram-tanaman': 3.2,
    'memberi-makan': 2.8, 'menulis': 3.2, 'jabat-tangan': 2.4, 'tos': 1.4,
    'peluk': 2.8, 'cium-tangan': 2.8, 'membungkuk-hormat': 2.4,
    'jari-hati': 2.2, 'mengajak': 2.2, 'menolak': 1.8,
    'mengiyakan-semangat': 1.8, 'tepuk-jidat': 2.4, 'tutup-mulut-kaget': 2.8,
    'bisik-bisik': 3.2, 'lompat-kegirangan': 1.8, 'joget': 3.6,
    'jatuh-tersandung': 2.2, 'bangun': 2.0, 'mendorong': 2.6,
    'menarik': 2.6, 'menendang-bola': 1.6, 'menangkap': 1.8,
    'melempar': 1.8, 'memanjat': 3.2, 'mengintip': 2.8,
    'bersembunyi': 2.8, 'melihat-jam': 2.2, 'menunggu-gelisah': 3.6,
    'mondar-mandir': 4.0, 'salam': 2.6, 'sungkem': 3.2,
  };
  const GESTURE_TAHAN = ['tangan-belakang', 'tangan-saku', 'pegang-cangkir',
    'berdoa', 'silang-tangan', 'tangan-di-lutut', 'pegang-kentongan',
    'mengetik-hp', 'menelepon', 'membaca', 'naik-motor', 'bersepeda',
    'mendorong-gerobak', 'mengendap', 'berlari-panik', 'sujud', 'rukuk',
    'pegang-sapu', 'pegang-payung', 'pegang-tas', 'pegang-senter',
    'pegang-bola', 'pegang-buku', 'pegang-hp', 'menunggu', 'mendengarkan',
    'berpikir', 'gugup', 'melihat-sekitar', 'menoleh', 'melihat-benda'];
  const ALIAS_ANIMASI = {
    idle: 'idle', diam: 'idle', walk: 'jalan', jalan: 'jalan',
    sprint: 'lari', run: 'lari', lari: 'lari', ngobrol: 'ngobrol',
    bicara: 'ngobrol', talk: 'ngobrol', jump: 'lompat', lompat: 'lompat',
    sit: 'duduk', duduk: 'duduk', wave: 'lambai', lambai: 'lambai',
    'interact-right': 'lambai', 'emote-yes': 'angguk', angguk: 'angguk',
    'emote-no': 'geleng', geleng: 'geleng',
  };
  const KUNCI_POSE = ['akarY', 'akarX', 'badanX', 'badanY', 'badanZ',
    'kepalaX', 'kepalaY', 'kepalaZ', 'bahuTurun', 'squash',
    'lenganKiriSwing', 'lenganKiriAbd', 'lenganKiriSiku', 'lenganKiriSikuZ',
    'lenganKiriPergelangan', 'lenganKananSwing', 'lenganKananAbd',
    'lenganKananSiku', 'lenganKananSikuZ', 'lenganKananPergelangan',
    'kakiKiriSwing', 'kakiKiriAbd', 'kakiKiriLutut', 'kakiKiriPergelangan',
    'kakiKananSwing', 'kakiKananAbd', 'kakiKananLutut', 'kakiKananPergelangan'];
  function poseKosong2D() {
    const p = {};
    for (const k of KUNCI_POSE) p[k] = 0;
    p.lenganKiriAbd = 0.10; p.lenganKananAbd = 0.10;
    p.lenganKiriSiku = 0.12; p.lenganKananSiku = 0.12;
    p.kakiKiriAbd = 0.04; p.kakiKananAbd = 0.04;
    return p;
  }
  // amplop gesture: antisipasi (mundur kecil) -> naik overshoot ->
  // tahan -> follow-through -> pulih. p = progres 0..1.
  function amplopGesture(p, tahan) {
    if (tahan) return 1;
    p = jepit(p, 0, 1);
    if (p < 0.14) return -0.10 * Math.sin(p / 0.14 * Math.PI);
    if (p < 0.42) return halus((p - 0.14) / 0.28) * 1.06;
    if (p < 0.60) return lerp(1.06, 1, halus((p - 0.42) / 0.18));
    if (p < 0.80) return 1;
    return 1 - halus((p - 0.80) / 0.20) * 1.04;
  }
  function setLenganPose(p, sisi, swing, abd, siku, sikuZ, e) {
    const aw = sisi > 0 ? 'lenganKiri' : 'lenganKanan';
    p[aw + 'Swing'] = lerp(p[aw + 'Swing'], swing, e);
    p[aw + 'Abd'] = lerp(p[aw + 'Abd'], abd, e);
    p[aw + 'Siku'] = lerp(p[aw + 'Siku'], siku, e);
    if (sikuZ != null) p[aw + 'SikuZ'] = lerp(p[aw + 'SikuZ'], sikuZ, e);
  }
  // terapkan gesture ke pose target; e = amplop, p = progres, t = waktu
  function terapkanGesture(p, nama, e, pr, t) {
    if (!nama || e === 0) return;
    const osil = Math.sin(t * 7.5);
    switch (nama) {
      case 'lambai': case 'lambai-pelan':
        setLenganPose(p, -1, 0.15, 2.15, 0.25, 0.55 + osil * 0.42, Math.abs(e));
        p.kepalaZ += 0.06 * e; break;
      case 'lambai-dua-tangan':
        setLenganPose(p, -1, 0.15, 2.05, 0.25, 0.55 + osil * 0.4, Math.abs(e));
        setLenganPose(p, 1, 0.15, 2.05, 0.25, -0.55 - osil * 0.4, Math.abs(e));
        p.akarY += Math.abs(Math.sin(t * 3.8)) * 0.03 * e; break;
      case 'menunjuk': case 'mengajak':
        setLenganPose(p, -1, 1.35, 0.18, 0.08, 0, e);
        p.badanY += -0.14 * e; p.kepalaY += -0.1 * e; break;
      case 'menunjuk-langit':
        setLenganPose(p, -1, 2.5, 0.35, 0.1, 0, e);
        p.kepalaX += -0.32 * e; break;
      case 'angguk': case 'angguk-lemah': case 'mengiyakan-semangat':
        p.kepalaX += Math.sin(pr * Math.PI * 4) * 0.24 * Math.abs(e) + 0.08 * e;
        if (nama === 'mengiyakan-semangat') p.akarY += Math.abs(Math.sin(pr * Math.PI * 4)) * 0.04;
        break;
      case 'geleng': case 'geleng-pelan': case 'geleng-keras': case 'menolak':
        p.kepalaY += Math.sin(pr * Math.PI * 4) *
          (nama === 'geleng-keras' ? 0.55 : 0.42) * Math.abs(e);
        if (nama === 'menolak') {
          setLenganPose(p, -1, 0.95, 0.3, 0.35, 0, e);
          setLenganPose(p, 1, 0.95, 0.3, 0.35, 0, e);
        }
        break;
      case 'usap-air-mata': case 'tutup-wajah': case 'tangan-di-pipi':
      case 'tepuk-jidat': case 'tutup-mulut-kaget': case 'garuk-kepala': {
        const ayun = nama === 'usap-air-mata' ? Math.sin(t * 2.6) * 0.14 : 0;
        setLenganPose(p, -1, 0.55 + ayun, 0.55, 2.25, 0.2, e);
        p.kepalaX += 0.16 * e; p.bahuTurun += 0.35 * e;
        if (nama === 'tutup-wajah') setLenganPose(p, 1, 0.55, 0.55, 2.25, -0.2, e);
        if (nama === 'garuk-kepala') {
          setLenganPose(p, -1, 0.3, 1.9, 2.5, 0.5 + Math.sin(t * 9) * 0.18, Math.abs(e));
          p.kepalaZ += 0.12 * e;
        }
        break;
      }
      case 'pegang-dada': case 'usap-dada': case 'berdoa':
        setLenganPose(p, -1, 0.42, 0.28, 1.85, 0.1, e);
        if (nama !== 'pegang-dada') setLenganPose(p, 1, 0.42, 0.28, 1.85, -0.1, e);
        p.kepalaX += 0.14 * e; break;
      case 'angkat-bahu':
        p.bahuTurun -= 0.85 * e;
        setLenganPose(p, -1, 0.1, 0.55, 0.5, 0, e);
        setLenganPose(p, 1, 0.1, 0.55, 0.5, 0, e);
        p.kepalaZ += 0.08 * e; break;
      case 'tepuk-tangan': case 'tos': case 'jari-hati': {
        const tepuk = nama === 'tepuk-tangan' ? Math.abs(Math.sin(t * 6.5)) * 0.3 : 0;
        setLenganPose(p, -1, 0.95, 0.12 + tepuk, 0.55, 0, e);
        setLenganPose(p, 1, 0.95, 0.12 + tepuk, 0.55, 0, e);
        p.akarY += tepuk * 0.05; break;
      }
      case 'acung-jempol': case 'jempol-dua':
        setLenganPose(p, -1, 0.75, 0.4, 1.15, 0, e);
        if (nama === 'jempol-dua') setLenganPose(p, 1, 0.75, 0.4, 1.15, 0, e);
        p.kepalaZ += 0.05 * e; break;
      case 'jabat-tangan': case 'serahkan': case 'ambil': case 'ambil-gelas':
      case 'menangkap': case 'memberi-makan':
        setLenganPose(p, -1, 1.05, 0.22, 0.28, 0, e);
        p.badanX += 0.12 * e; p.badanY += -0.1 * e; break;
      case 'peluk':
        setLenganPose(p, -1, 1.15, 0.75, 0.7, 0, e);
        setLenganPose(p, 1, 1.15, 0.75, 0.7, 0, e);
        p.badanX += 0.1 * e; break;
      case 'makan': case 'minum': case 'menelepon':
        setLenganPose(p, -1, 0.45, 0.42, 2.35, 0.15, e);
        p.kepalaX += (nama === 'minum' ? -0.18 : 0.1) * e; break;
      case 'mengetik-hp': case 'pegang-hp': case 'membaca': case 'pegang-buku':
      case 'pegang-cangkir': case 'berhitung-uang': case 'menulis':
      case 'melihat-jam': case 'berpikir': {
        const ketik = nama === 'mengetik-hp' ? Math.sin(t * 11) * 0.05 : 0;
        setLenganPose(p, -1, 0.62 + ketik, 0.3, 1.35, 0, e);
        setLenganPose(p, 1, 0.62 - ketik, 0.3, 1.35, 0, e);
        p.kepalaX += 0.30 * e; break;
      }
      case 'tangan-belakang':
        setLenganPose(p, -1, -0.55, 0.18, 0.35, 0, e);
        setLenganPose(p, 1, -0.55, 0.18, 0.35, 0, e);
        p.badanX += -0.04 * e; break;
      case 'tangan-saku':
        setLenganPose(p, -1, 0.12, 0.42, 0.85, 0, e);
        setLenganPose(p, 1, 0.12, 0.42, 0.85, 0, e);
        p.bahuTurun += 0.3 * e; break;
      case 'silang-tangan':
        setLenganPose(p, -1, 0.5, 0.12, 2.0, 0.55, e);
        setLenganPose(p, 1, 0.58, 0.12, 2.0, -0.55, e);
        p.badanX += -0.05 * e; break;
      case 'naik-motor': case 'bersepeda':
        setLenganPose(p, -1, 0.85, 0.38, 0.45, 0, e);
        setLenganPose(p, 1, 0.85, 0.38, 0.45, 0, e);
        p.badanX += 0.22 * e; break;
      case 'mendorong': case 'mendorong-gerobak': case 'menarik':
        setLenganPose(p, -1, 1.1, 0.3, 0.25, 0, e);
        setLenganPose(p, 1, 1.1, 0.3, 0.25, 0, e);
        p.badanX += (nama === 'menarik' ? -0.18 : 0.24) * e; break;
      case 'menyapu': case 'mengepel': case 'pegang-sapu': case 'memasak':
      case 'mencuci': case 'memotong': case 'menjahit': case 'menyiram-tanaman': {
        const ayun = Math.sin(t * 2.8) * 0.22;
        setLenganPose(p, -1, 0.75 + ayun, 0.3, 0.65, 0, e);
        setLenganPose(p, 1, 0.55 - ayun, 0.3, 0.85, 0, e);
        p.badanX += 0.28 * e; p.badanZ += ayun * 0.25 * e; break;
      }
      case 'mengangkat-barang': case 'pegang-bola':
        setLenganPose(p, -1, 0.8, 0.45, 1.0, 0, e);
        setLenganPose(p, 1, 0.8, 0.45, 1.0, 0, e);
        p.badanX += 0.14 * e; break;
      case 'lompat': case 'lompat-kegirangan': {
        const lompat = Math.sin(jepit(pr, 0, 1) * Math.PI);
        p.akarY += lompat * 0.42;
        p.squash += (pr < 0.18 || pr > 0.85) ? 0.10 : -0.05;
        setLenganPose(p, -1, 0.4, 1.5, 0.3, 0, lompat);
        setLenganPose(p, 1, 0.4, 1.5, 0.3, 0, lompat);
        p.kakiKiriLutut += lompat * 0.7; p.kakiKananLutut += lompat * 0.7;
        break;
      }
      case 'joget': {
        const goyang = Math.sin(t * 5.2);
        p.akarY += Math.abs(Math.sin(t * 5.2)) * 0.06 * e;
        p.badanZ += goyang * 0.14 * e;
        setLenganPose(p, -1, 0.3, 1.15 + goyang * 0.5, 0.7, 0.4, Math.abs(e));
        setLenganPose(p, 1, 0.3, 1.15 - goyang * 0.5, 0.7, -0.4, Math.abs(e));
        p.kepalaZ += goyang * 0.1 * e; break;
      }
      case 'membungkuk-hormat': case 'salam': case 'sungkem': case 'tunduk':
      case 'rukuk': case 'cium-tangan':
        p.badanX += (nama === 'tunduk' ? 0.25 : 0.55) * e;
        p.kepalaX += 0.25 * e;
        if (nama === 'salam' || nama === 'sungkem') {
          setLenganPose(p, -1, 0.45, 0.25, 1.7, 0.1, e);
          setLenganPose(p, 1, 0.45, 0.25, 1.7, -0.1, e);
        }
        break;
      case 'menengadah':
        p.kepalaX += -0.45 * e; p.badanX += -0.12 * e;
        setLenganPose(p, -1, 0.2, 0.7, 0.4, 0, e);
        setLenganPose(p, 1, 0.2, 0.7, 0.4, 0, e); break;
      case 'menendang-bola':
        p.kakiKananSwing = lerp(p.kakiKananSwing, 1.5, e);
        p.kakiKananLutut = lerp(p.kakiKananLutut, 0.25, e);
        p.badanX += -0.1 * e;
        setLenganPose(p, 1, -0.4, 0.6, 0.4, 0, e); break;
      case 'melempar':
        setLenganPose(p, -1, lerp(-0.9, 1.9, halus(pr)), 0.5, 0.5, 0, Math.abs(e));
        p.badanY += Math.sin(pr * Math.PI) * 0.25; break;
      case 'tepuk-bahu':
        setLenganPose(p, -1, 0.55, 0.5, 1.9, -0.5, e); break;
      case 'bisik-bisik':
        setLenganPose(p, -1, 0.5, 0.45, 2.2, 0.2, e);
        p.badanZ += 0.16 * e; p.kepalaZ += 0.14 * e; break;
      case 'menunggu': case 'menunggu-gelisah': case 'gugup': case 'mendengarkan':
        p.badanZ += Math.sin(t * 1.7) * 0.045 * e;
        setLenganPose(p, -1, 0.35, 0.3, 1.15, 0, e);
        setLenganPose(p, 1, 0.35, 0.3, 1.15, 0, e);
        p.kepalaZ += Math.sin(t * 0.9) * 0.05 * e; break;
      case 'menoleh': case 'melihat-sekitar': case 'melihat-benda': case 'mengintip':
        p.kepalaY += Math.sin(t * 1.15) * 0.55 * e;
        p.badanY += Math.sin(t * 1.15 - 0.4) * 0.2 * e; break;
      case 'bersembunyi': case 'mengendap':
        p.badanX += 0.5 * e; p.akarY -= 0.22 * e;
        p.kakiKiriLutut += 0.8 * e; p.kakiKananLutut += 0.8 * e;
        p.kakiKiriSwing += 0.55 * e; p.kakiKananSwing += 0.55 * e; break;
      case 'jatuh-tersandung':
        p.badanX += Math.sin(pr * Math.PI) * 0.55;
        setLenganPose(p, -1, 1.2, 0.8, 0.3, 0, Math.sin(pr * Math.PI));
        setLenganPose(p, 1, 1.2, 0.8, 0.3, 0, Math.sin(pr * Math.PI));
        break;
      case 'bangun':
        p.badanX += (1 - halus(pr)) * 0.4;
        p.akarY -= (1 - halus(pr)) * 0.3; break;
      case 'pegang-tas': case 'pegang-senter': case 'pegang-kentongan':
      case 'pegang-payung':
        setLenganPose(p, -1, 0.55, 0.35, 1.05, 0, e); break;
      case 'tangan-di-lutut':
        setLenganPose(p, -1, 0.55, 0.35, 0.35, 0, e);
        setLenganPose(p, 1, 0.55, 0.35, 0.35, 0, e);
        p.badanX += 0.3 * e; break;
      case 'sujud':
        p.badanX += 1.15 * e; p.akarY -= 0.55 * e;
        p.kakiKiriLutut += 2.1 * e; p.kakiKananLutut += 2.1 * e;
        setLenganPose(p, -1, 1.3, 0.4, 0.2, 0, e);
        setLenganPose(p, 1, 1.3, 0.4, 0.2, 0, e); break;
      case 'memanjat': {
        const panjat = Math.sin(t * 3.4);
        setLenganPose(p, -1, 2.3 + panjat * 0.4, 0.5, 0.5, 0, Math.abs(e));
        setLenganPose(p, 1, 2.3 - panjat * 0.4, 0.5, 0.5, 0, Math.abs(e));
        p.kakiKiriSwing += panjat * 0.5 * e; p.kakiKananSwing -= panjat * 0.5 * e;
        p.kakiKiriLutut += 0.9 * e; p.kakiKananLutut += 0.9 * e; break;
      }
      default:
        // gesture tak dikenal: anggukan + angkat tangan ringan, tidak crash
        setLenganPose(p, -1, 0.55, 0.4, 0.8, 0, e);
        p.kepalaX += Math.sin(pr * Math.PI * 2) * 0.12 * Math.abs(e);
        break;
    }
  }

  // ================= rasterisasi SVG -> texture (cache per hash) =================
  const cacheTekstur = new Map();
  const MAKS_CACHE_TEKTUR = 320;
  function teksturDariSVG(svg, lebarPx, tinggiPx, warnaDasar) {
    const THREE = global.THREE;
    if (!THREE || typeof document === 'undefined' ||
        typeof Image === 'undefined' || typeof Blob === 'undefined' ||
        typeof URL === 'undefined' || !URL.createObjectURL)
      return null;
    const kunci = hashTeks(svg) + '|' + lebarPx + 'x' + tinggiPx;
    if (cacheTekstur.has(kunci)) {
      const ada = cacheTekstur.get(kunci);
      cacheTekstur.delete(kunci); cacheTekstur.set(kunci, ada); // LRU
      return ada;
    }
    const canvas = document.createElement('canvas');
    canvas.width = lebarPx; canvas.height = tinggiPx;
    const ctx = canvas.getContext('2d');
    if (warnaDasar) { // placeholder warna sampai SVG selesai diraster
      ctx.fillStyle = warnaDasar;
      const r = Math.min(lebarPx, tinggiPx) * 0.32;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(2, 2, lebarPx - 4, tinggiPx - 4, r);
      else ctx.rect(2, 2, lebarPx - 4, tinggiPx - 4);
      ctx.fill();
    }
    const tekstur = new THREE.CanvasTexture(canvas);
    if (THREE.sRGBEncoding) tekstur.encoding = THREE.sRGBEncoding;
    tekstur.minFilter = THREE.LinearMipmapLinearFilter;
    tekstur.magFilter = THREE.LinearFilter;
    tekstur.anisotropy = 4;
    const entri = { tekstur, canvas, siap: false };
    cacheTekstur.set(kunci, entri);
    while (cacheTekstur.size > MAKS_CACHE_TEKTUR) {
      const tertua = cacheTekstur.keys().next().value;
      if (tertua === kunci) break;
      const lama = cacheTekstur.get(tertua);
      cacheTekstur.delete(tertua);
      if (lama && lama.tekstur) lama.tekstur.dispose();
    }
    const url = URL.createObjectURL(
      new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, lebarPx, tinggiPx);
      ctx.drawImage(img, 0, 0, lebarPx, tinggiPx);
      tekstur.needsUpdate = true;
      entri.siap = true;
      URL.revokeObjectURL(url);
    };
    img.onerror = () => { URL.revokeObjectURL(url); };
    img.src = url;
    return entri;
  }
  // Texture dari PNG file/dataURL per bagian; placeholder transparan
  // (alphaTest menyembunyikan plane sampai gambar termuat).
  function teksturDariGambar(src, lebarPx, tinggiPx) {
    const THREE = global.THREE;
    if (!THREE || typeof document === 'undefined' ||
        typeof Image === 'undefined')
      return null;
    const kunci = 'gambar|' + src + '|' + lebarPx + 'x' + tinggiPx;
    if (cacheTekstur.has(kunci)) {
      const ada = cacheTekstur.get(kunci);
      cacheTekstur.delete(kunci); cacheTekstur.set(kunci, ada);
      return ada;
    }
    const canvas = document.createElement('canvas');
    canvas.width = lebarPx; canvas.height = tinggiPx;
    const ctx = canvas.getContext('2d');
    const tekstur = new THREE.CanvasTexture(canvas);
    if (THREE.sRGBEncoding) tekstur.encoding = THREE.sRGBEncoding;
    tekstur.minFilter = THREE.LinearMipmapLinearFilter;
    tekstur.magFilter = THREE.LinearFilter;
    tekstur.anisotropy = 4;
    const entri = { tekstur, canvas, siap: false };
    cacheTekstur.set(kunci, entri);
    while (cacheTekstur.size > MAKS_CACHE_TEKTUR) {
      const tertua = cacheTekstur.keys().next().value;
      if (tertua === kunci) break;
      const lama = cacheTekstur.get(tertua);
      cacheTekstur.delete(tertua);
      if (lama && lama.tekstur) lama.tekstur.dispose();
    }
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, lebarPx, tinggiPx);
      ctx.drawImage(img, 0, 0, lebarPx, tinggiPx);
      tekstur.needsUpdate = true;
      entri.siap = true;
    };
    img.onerror = () => { entri.gagal = true; };
    img.src = src;
    return entri;
  }
  const WARNA_DASAR_BAGIAN = {
    head: 'kulit', neck: 'kulit', handL: 'kulit', handR: 'kulit',
    hair: 'rambut', torso: 'pakaian', clothing: 'pakaian',
    armUpperL: 'pakaian', armUpperR: 'pakaian',
    armLowerL: 'kulit', armLowerR: 'kulit',
    legUpperL: 'celana', legUpperR: 'celana',
    legLowerL: 'celana', legLowerR: 'celana',
    feetL: 'outline', feetR: 'outline', accessory: 'aksesori',
  };

  // ================= karakter 2D (rig Three) =================
  class Karakter2DKarakter {
    constructor(data, opsi) {
      opsi = opsi || {};
      const THREE = global.THREE;
      if (!THREE)
        throw new Error('Karakter2D.buatKarakter butuh THREE (r128) dimuat lebih dulu');
      this.THREE = THREE;
      const v = validasiKarakter(data || {});
      this.data = v.karakter || validasiKarakter({}).karakter;
      this.errorValidasi = v.error;
      this.nama = this.data.nama;
      this.id = this.data.id;
      this.varian = opsi.varian || this.data.id;
      this.tinggi = angka(opsi.tinggi, 2.6);
      this.mode = opsi.mode === 'billboard' ? 'billboard' : 'directional';
      this.kameraRef = opsi.kamera || null;
      this.kecepatanPutar = angka(opsi.kecepatanPutar, 10);
      this.radiusKapsul = RADIUS_KAPSUL * this.tinggi / 2.6;
      this.seed = parseInt(hashTeks(this.id).split(':')[0], 36) % 1000 / 1000;

      this.group = new THREE.Group();
      this.grup = this.group;
      this.akar = new THREE.Group(); // billboard yaw + flip + squash
      this.group.add(this.akar);

      // bayangan kontak (blob) — di grup, tidak ikut flip
      const blob = new THREE.Mesh(new THREE.CircleGeometry(0.52, 24),
        new THREE.MeshBasicMaterial({ color: 0x1c2a14, transparent: true,
          opacity: 0.22, depthWrite: false }));
      blob.rotation.x = -Math.PI / 2;
      blob.position.y = 0.02;
      blob.renderOrder = 1;
      blob.scale.setScalar(this.tinggi / 2.6);
      this.group.add(blob);
      this.blob = blob;

      // --- hierarki sendi ---
      const G = () => new THREE.Group();
      const S = this.sendi = {
        pinggul: G(), torso: G(), leher: G(), kepala: G(), wajah: G(),
        rambut: G(),
        bahuL: G(), sikuL: G(), pergelanganL: G(),
        bahuR: G(), sikuR: G(), pergelanganR: G(),
        pangkalL: G(), lututL: G(), ankleL: G(),
        pangkalR: G(), lututR: G(), ankleR: G(),
      };
      this.akar.add(S.pinggul);
      S.pinggul.add(S.torso);
      S.torso.position.set(0, DIM.torsoYRel, 0);
      S.torso.add(S.leher);
      S.leher.position.set(0, DIM.leherYRel, 0);
      S.leher.add(S.kepala);
      S.kepala.position.set(0, DIM.kepalaYRel, 0);
      S.kepala.add(S.rambut);
      S.kepala.add(S.wajah);
      for (const sisi of ['L', 'R']) {
        S.torso.add(S['bahu' + sisi]);
        S['bahu' + sisi].add(S['siku' + sisi]);
        S['siku' + sisi].add(S['pergelangan' + sisi]);
        S.pinggul.add(S['pangkal' + sisi]);
        S['pangkal' + sisi].add(S['lutut' + sisi]);
        S['lutut' + sisi].add(S['ankle' + sisi]);
      }
      // --- mesh plane per bagian, pivot di sendi ---
      this.meshBagian = {};
      this.hashBagian = {};
      const indukMesh = {
        accessory: S.torso, torso: S.pinggul, clothing: S.torso,
        neck: S.leher, head: S.kepala, hair: S.rambut,
        eyeL: S.wajah, eyeR: S.wajah, browL: S.wajah, browR: S.wajah,
        mouth: S.wajah, nose: S.wajah,
        armUpperL: S.bahuL, armLowerL: S.sikuL, handL: S.pergelanganL,
        armUpperR: S.bahuR, armLowerR: S.sikuR, handR: S.pergelanganR,
        legUpperL: S.pangkalL, legLowerL: S.lututL, feetL: S.ankleL,
        legUpperR: S.pangkalR, legLowerR: S.lututR, feetR: S.ankleR,
      };
      for (const nama of DAFTAR_BAGIAN) {
        const def = BAGIAN[nama];
        const geo = new THREE.PlaneGeometry(def.ukuran[0], def.ukuran[1]);
        geo.translate(-def.pivot[0], -def.pivot[1], 0);
        const bahan = new THREE.MeshLambertMaterial({
          transparent: false, alphaTest: 0.45, side: THREE.DoubleSide,
          emissive: new THREE.Color(0x666666),
        });
        const mesh = new THREE.Mesh(geo, bahan);
        mesh.castShadow = true;
        mesh.receiveShadow = false;
        mesh.renderOrder = def.layer;
        mesh.position.z = def.layer * 0.004;
        mesh.customDepthMaterial = new THREE.MeshDepthMaterial({
          depthPacking: THREE.RGBADepthPacking, alphaTest: 0.45,
        });
        if (BAGIAN_WAJAH.includes(nama))
          mesh.position.set(def.anchor[0], def.anchor[1], def.layer * 0.004);
        indukMesh[nama].add(mesh);
        this.meshBagian[nama] = mesh;
      }
      this.aksenKepala = null;
      if (global.Aksen && global.Aksen.buat) {
        try {
          this.aksenKepala = global.Aksen.buat(0.5);
          this.aksenKepala.grup.position.set(0.34, 0.62, 0.08);
          S.kepala.add(this.aksenKepala.grup);
        } catch (e) { this.aksenKepala = null; }
      }

      // --- keadaan & animasi ---
      this.animasi = 'idle';
      this.saatIni = 'idle';
      this.keadaan = { animasi: 'idle', postur: 'berdiri', gesture: null,
        gestureT: 0, gestureDurasi: 0, ekspresi: this.data.ekspresiBawaan };
      this.pose = poseKosong2D();
      this.bobot = { idle: 1, jalan: 0, lari: 0, bicara: 0, duduk: 0,
        reach: 0, gesture: 0 };
      this.waktu = this.seed * 10;
      this.faseJarakSim = 0;
      this.aksiT = 0;
      this.tujuan = null;
      this.kontakKiri = true;
      this.kontakKanan = true;
      this.flip = 1; this.flipKini = 1;
      this.arahKini = 'depan'; // depan|samping|belakang (varian asetGambar)
      this.kunciKepala = null;
      this.anchorBahuKini = {};
      this.propertiSlot = null;
      this.profilKini = 0; this.belakangKini = 0; this.menghadapKini = 1;
      this.kepalaLag = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
      this.rambutLag = { z: 0, v: 0 };
      this.aksesoriLag = { z: 0, v: 0 };
      this.kedipT = 1.2 + this.seed * 2.5;
      this.kedipFase = 0;
      this.propertiAktif = undefined;
      this.propertiObj = null;
      this.kualitas = 'standard';
      const awal = parameterEkspresi(this.data.ekspresiBawaan, 1);
      this.wajah = Object.assign({}, awal);
      this.wajahTarget = Object.assign({}, awal);
      this.mulutBentukKini = awal.mulutBentuk;
      this.kunciWajah = {};

      this.terapkanProporsi();
      this.terapkanVisibilitasGambar();
      this.segarkanSemuaBagian();
    }

    // Karakter asetGambar utuh: bagian tanpa potongan (mata/alis/hidung/
    // rambut/pakaian/tangan) disembunyikan — wajah & rambut sudah menyatu
    // di potongan kepala. Mulut tetap ada sebagai overlay lip-sync kecil
    // yang hanya muncul saat bicara.
    terapkanVisibilitasGambar() {
      const g = this.data.asetGambar || {};
      this.punyaGambar = Object.keys(g).length > 0;
      this.punyaSamping = Object.values(g).some(e => e && e.samping);
      const sembunyi = this.punyaGambar && this.data.sembunyikanTanpaGambar;
      for (const nama of DAFTAR_BAGIAN)
        this.meshBagian[nama].visible =
          !(sembunyi && !g[nama] && nama !== 'mouth');
      if (sembunyi) this.meshBagian.mouth.visible = false;
      const rigMulut = this.data.rig && this.data.rig.mouth;
      if (rigMulut && rigMulut.ukuran)
        this.aturGeometriBagian('mouth', rigMulut.ukuran, [0, 0]);
    }
    aturGeometriBagian(nama, ukuran, pivot) {
      const mesh = this.meshBagian[nama];
      const kunci = ukuran[0] + 'x' + ukuran[1] + '|' + pivot.join(',');
      if (mesh.userData.geoKunci === kunci) return;
      mesh.userData.geoKunci = kunci;
      const geo = new this.THREE.PlaneGeometry(ukuran[0], ukuran[1]);
      geo.translate(-pivot[0], -pivot[1], 0);
      mesh.geometry.dispose();
      mesh.geometry = geo;
    }

    // proporsi -> posisi sendi + skala plane (tanpa membuat ulang rig)
    terapkanProporsi() {
      const p = this.data.proporsi, S = this.sendi;
      this.pinggulY = 0.18 + (DIM.paha + DIM.betis) * p.panjangKaki;
      const tinggiAlami = this.pinggulY + DIM.torsoYRel + DIM.leherYRel +
        DIM.kepalaYRel + 0.60 * p.kepala;
      this.skala = this.tinggi / tinggiAlami;
      this.bahuYDunia = (this.pinggulY + DIM.torsoYRel + DIM.bahuYRel) * this.skala;
      S.pinggul.position.y = this.pinggulY;
      const gambarUtuh = this.data.sembunyikanTanpaGambar &&
        Object.keys(this.data.asetGambar || {}).length > 0;
      S.kepala.scale.setScalar(gambarUtuh ? 1 : p.kepala);
      for (const nama of ['torso', 'clothing', 'accessory'])
        this.meshBagian[nama].scale.x = gambarUtuh ? 1 : p.lebarBadan;
      for (const sisi of ['L', 'R']) {
        const tanda = sisi === 'L' ? 1 : -1;
        S['bahu' + sisi].position.set(tanda * DIM.bahuX * p.lebarBadan,
          DIM.bahuYRel, 0);
        S['siku' + sisi].position.set(0, -DIM.lenganAtas * p.panjangLengan, 0);
        S['pergelangan' + sisi].position.set(0,
          -DIM.lenganBawah * p.panjangLengan, 0);
        this.meshBagian['armUpper' + sisi].scale.y =
          gambarUtuh ? 1 : p.panjangLengan;
        this.meshBagian['armLower' + sisi].scale.y =
          gambarUtuh ? 1 : p.panjangLengan;
        S['pangkal' + sisi].position.set(
          tanda * 0.16 * (0.7 + 0.3 * p.lebarBadan), -0.02, 0);
        S['lutut' + sisi].position.set(0, -DIM.paha * p.panjangKaki, 0);
        S['ankle' + sisi].position.set(0, -DIM.betis * p.panjangKaki, 0);
        this.meshBagian['legUpper' + sisi].scale.y =
          gambarUtuh ? 1 : p.panjangKaki;
        this.meshBagian['legLower' + sisi].scale.y =
          gambarUtuh ? 1 : p.panjangKaki;
      }
      // override rig dari character.json (anchor/layer per bagian)
      const rig = this.data.rig || {};
      const sendiBagian = {
        armUpperL: S.bahuL, armUpperR: S.bahuR,
        armLowerL: S.sikuL, armLowerR: S.sikuR,
        handL: S.pergelanganL, handR: S.pergelanganR,
        legUpperL: S.pangkalL, legUpperR: S.pangkalR,
        legLowerL: S.lututL, legLowerR: S.lututR,
        feetL: S.ankleL, feetR: S.ankleR,
        head: S.kepala, neck: S.leher, torso: S.torso,
      };
      this.sendiBagian = sendiBagian;
      for (const nama of Object.keys(rig)) {
        const r = rig[nama];
        if (r.anchor && sendiBagian[nama])
          sendiBagian[nama].position.set(r.anchor[0], r.anchor[1],
            sendiBagian[nama].position.z);
        if (r.anchor && BAGIAN_WAJAH.includes(nama))
          this.meshBagian[nama].position.set(r.anchor[0], r.anchor[1],
            this.meshBagian[nama].position.z);
        if (r.layer != null) {
          this.meshBagian[nama].renderOrder = r.layer;
          this.meshBagian[nama].position.z = r.layer * 0.004;
        }
      }
    }

    skalaPiksel() {
      return this.kualitas === 'rendah' || this.kualitas === 'low' ? 170
        : this.kualitas === 'tinggi' || this.kualitas === 'high' ? 420 : 300;
    }
    // Entri asetGambar aktif untuk bagian ini (ekspresi kepala / arah).
    entriGambarAktif(nama) {
      const g = this.data.asetGambar && this.data.asetGambar[nama];
      if (nama === 'head' && this.arahKini === 'depan') {
        const kepala = pilihKepalaEkspresi(this.data,
          this.keadaan && this.keadaan.ekspresi);
        if (kepala) return kepala;
      }
      if (!g) return null;
      if (this.arahKini !== 'depan' && g[this.arahKini])
        return g[this.arahKini];
      return g;
    }
    // segarkan texture satu bagian hanya bila hash SVG/gambar berubah
    segarkanBagian(nama, keadaanWajah) {
      const entriGambar = this.entriGambarAktif(nama);
      if (entriGambar) {
        const hash = 'gambar|' + entriGambar.src + '|' + this.skalaPiksel();
        if (this.hashBagian[nama] === hash) return false;
        this.hashBagian[nama] = hash;
        const def = BAGIAN[nama];
        const ukuran = entriGambar.ukuran || def.ukuran;
        const pivot = entriGambar.pivot || def.pivot;
        this.aturGeometriBagian(nama, ukuran, pivot);
        if (entriGambar.anchor && this.sendiBagian[nama]) {
          const sendi = this.sendiBagian[nama];
          sendi.position.set(entriGambar.anchor[0], entriGambar.anchor[1],
            sendi.position.z);
          if (nama === 'armUpperL' || nama === 'armUpperR')
            this.anchorBahuKini[nama.slice(-1)] = entriGambar.anchor;
        }
        const sp = this.skalaPiksel();
        const entri = teksturDariGambar(entriGambar.src,
          Math.max(32, Math.round(ukuran[0] * sp)),
          Math.max(32, Math.round(ukuran[1] * sp)));
        if (!entri) return false;
        const mesh = this.meshBagian[nama];
        mesh.material.map = entri.tekstur;
        mesh.material.emissiveMap = entri.tekstur;
        mesh.material.needsUpdate = true;
        mesh.customDepthMaterial.map = entri.tekstur;
        mesh.customDepthMaterial.needsUpdate = true;
        return true;
      }
      const svg = svgBagian(nama, this.data, keadaanWajah || {});
      const hash = hashTeks(svg) + '|' + this.skalaPiksel();
      if (this.hashBagian[nama] === hash) return false;
      this.hashBagian[nama] = hash;
      const u = BAGIAN[nama].ukuran, sp = this.skalaPiksel();
      this.aturGeometriBagian(nama, u, BAGIAN[nama].pivot);
      const kunciWarna = WARNA_DASAR_BAGIAN[nama];
      const entri = teksturDariSVG(svg,
        Math.max(32, Math.round(u[0] * sp)),
        Math.max(32, Math.round(u[1] * sp)),
        kunciWarna ? this.data.warna[kunciWarna] : null);
      if (!entri) return false;
      const mesh = this.meshBagian[nama];
      mesh.material.map = entri.tekstur;
      mesh.material.emissiveMap = entri.tekstur;
      mesh.material.needsUpdate = true;
      mesh.customDepthMaterial.map = entri.tekstur;
      mesh.customDepthMaterial.needsUpdate = true;
      return true;
    }
    segarkanSemuaBagian(keadaanWajah) {
      for (const nama of DAFTAR_BAGIAN) this.segarkanBagian(nama, keadaanWajah);
    }
    // ganti data karakter (warna/model/rambut/pakaian/aksesori/asetSVG)
    // tanpa membuat ulang rig; texture cache dipakai ulang via hash
    setKarakter(data) {
      const v = validasiKarakter(data || {});
      if (!v.karakter) return false;
      this.data = v.karakter;
      this.errorValidasi = v.error;
      this.nama = this.data.nama;
      this.id = this.data.id;
      this.terapkanProporsi();
      this.kunciWajah = {};
      this.kunciKepala = null;
      this.anchorBahuKini = {};
      this.terapkanVisibilitasGambar();
      this.segarkanSemuaBagian(this.wajahSvgKini());
      return true;
    }
    setMode(mode) {
      this.mode = mode === 'billboard' ? 'billboard' : 'directional';
      return true;
    }
    setKamera(kameraAtauPosisi) {
      this.kameraRef = kameraAtauPosisi || null;
      return true;
    }
    posisiKamera() {
      const ref = this.kameraRef;
      const pos = (ref && ref.position) || ref ||
        (global.camera && global.camera.position) || null;
      if (pos && isFinite(pos.x) && isFinite(pos.z)) return pos;
      return null;
    }

    setAnimasi(nama) {
      if (POSTUR.includes(nama))
        return this.setKeadaan({ postur: nama, animasi: 'idle' });
      if (DURASI_GESTURE[nama] || GESTURE_TAHAN.includes(nama)) {
        if (this.keadaan.gesture !== nama) this.aksiT = 0;
        return this.setKeadaan({ gesture: nama });
      }
      const a = ALIAS_ANIMASI[nama] || 'idle';
      if (a === 'duduk') return this.setKeadaan({ postur: 'duduk', animasi: 'idle' });
      if (a === 'lompat') {
        if (this.keadaan.gesture !== 'lompat') this.aksiT = 0;
        return this.setKeadaan({ gesture: 'lompat' });
      }
      if (a !== this.animasi) { this.animasi = a; this.aksiT = 0; }
      this.keadaan.animasi = a;
      if (a === 'jalan' || a === 'lari') this.keadaan.postur = 'berdiri';
      this.saatIni = nama;
      return true;
    }
    setKeadaan(k) {
      k = k || {};
      const gestureLama = this.keadaan.gesture;
      Object.assign(this.keadaan, k);
      this.animasi = ALIAS_ANIMASI[this.keadaan.animasi] || this.keadaan.animasi || 'idle';
      if (this.keadaan.gesture !== gestureLama && k.gestureT == null)
        this.aksiT = 0;
      this.saatIni = this.keadaan.gesture || this.keadaan.postur || this.animasi;
      if (k.ekspresi !== undefined || k.ekspresiIntensitas !== undefined ||
          k.lirikan !== undefined || k.aksen !== undefined)
        this.setEkspresi(
          k.ekspresi !== undefined ? k.ekspresi : this.keadaan.ekspresi,
          k.ekspresiIntensitas, k.lirikan);
      if (k.kualitas !== undefined) this.kualitas = k.kualitas;
      return true;
    }
    setEkspresi(nama, intensitas, lirikan) {
      this.keadaan.ekspresi = nama || 'netral';
      if (intensitas !== undefined) this.keadaan.ekspresiIntensitas = intensitas;
      if (lirikan !== undefined) this.keadaan.lirikan = lirikan;
      this.wajahTarget = parameterEkspresi(this.keadaan.ekspresi,
        this.keadaan.ekspresiIntensitas == null ? 1
          : this.keadaan.ekspresiIntensitas);
      return true;
    }
    setProperti(nama) {
      if (this.propertiAktif === nama) return true;
      this.propertiAktif = nama;
      if (this.propertiObj) {
        if (this.propertiObj.parent)
          this.propertiObj.parent.remove(this.propertiObj);
        this.propertiObj = null;
      }
      this.propertiSlot = (nama && global.Properti && global.Properti.SLOT)
        ? global.Properti.SLOT[nama] || null : null;
      if (nama && global.Properti && global.Properti.buat) {
        try {
          this.propertiObj = global.Properti.buat(nama, { gambar: true });
        } catch (e) { this.propertiObj = null; }
        if (this.propertiObj) {
          if ((global.Properti.KENDARAAN || []).includes(nama))
            this.group.add(this.propertiObj);
          else if (this.propertiSlot === 'kepala')
            this.sendi.kepala.add(this.propertiObj);
          else if (this.propertiSlot === 'torso' ||
                   this.propertiSlot === 'punggung')
            this.sendi.torso.add(this.propertiObj);
          else if (this.propertiSlot === 'pinggul')
            this.sendi.pinggul.add(this.propertiObj);
          else this.sendi.pergelanganR.add(this.propertiObj);
        }
      }
      return true;
    }
    mainkan(nama) { return this.setAnimasi(nama); }
    daftarAnimasi() {
      const daftar = ['idle', 'jalan', 'lari', 'ngobrol', 'lompat',
        ...POSTUR, ...Object.keys(DURASI_GESTURE), ...GESTURE_TAHAN];
      return [...new Set(daftar)].map(nama => ({ nama, label: nama }));
    }
    jalanKe(x, z, opsi) {
      opsi = opsi || {};
      this.tujuan = { x, z, lari: !!opsi.lari,
        kecepatan: opsi.kecepatan || (opsi.lari ? 4.2 : 2.3),
        selesai: opsi.selesai || null };
      this.setKeadaan({ postur: 'berdiri', gesture: null });
      this.setAnimasi(this.tujuan.lari ? 'lari' : 'jalan');
      return this;
    }
    berhenti() {
      this.tujuan = null;
      this.setKeadaan({ animasi: 'idle', postur: 'berdiri', gesture: null });
      return this;
    }
    dispose() {
      if (this.group.parent) this.group.parent.remove(this.group);
      this.group.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
        if (o.customDepthMaterial) o.customDepthMaterial.dispose();
      });
      // texture di cache bersama tidak dibuang (dipakai karakter lain)
      return true;
    }
    wajahSvgKini() {
      return Object.assign({}, this.wajah, {
        mulutBentuk: this.mulutBentukKini,
        arah: this.belakangKini > 0.5 ? 'belakang' : 'depan',
      });
    }

    update(dt) {
      dt = Math.min(Math.max(dt || 0, 0), 0.05);
      this.waktu += dt;
      const t = this.waktu, kd = this.keadaan;

      // --- jalanKe sendiri (tanpa app) ---
      let kecepatanSim = 0;
      if (this.tujuan) {
        const dx = this.tujuan.x - this.group.position.x;
        const dz = this.tujuan.z - this.group.position.z;
        const jarak = Math.hypot(dx, dz);
        const langkah = this.tujuan.kecepatan * dt;
        kecepatanSim = this.tujuan.kecepatan;
        if (jarak <= Math.max(langkah, 0.05)) {
          this.group.position.x = this.tujuan.x;
          this.group.position.z = this.tujuan.z;
          const selesai = this.tujuan.selesai;
          this.tujuan = null;
          this.setAnimasi('idle');
          if (selesai) selesai(this);
        } else {
          const targetYaw = Math.atan2(dx, dz);
          let beda = targetYaw - this.group.rotation.y;
          while (beda > Math.PI) beda -= Math.PI * 2;
          while (beda < -Math.PI) beda += Math.PI * 2;
          this.group.rotation.y += beda * Math.min(1, this.kecepatanPutar * dt);
          this.group.position.x += dx / jarak * langkah;
          this.group.position.z += dz / jarak * langkah;
          this.faseJarakSim += langkah;
        }
      }

      // --- maksud -> gesture/postur bila gesture kosong ---
      let gesture = kd.gesture || null;
      let postur = kd.postur || 'berdiri';
      const maksudNama = kd.maksud
        ? (typeof kd.maksud === 'string' ? kd.maksud : kd.maksud.maksud) : null;
      if (maksudNama !== this.maksudTerakhir) {
        this.maksudTerakhir = maksudNama;
        if (!kd.gesture) this.aksiT = 0;
      }
      if (!gesture && maksudNama) {
        gesture = { ambil: 'ambil', serahkan: 'serahkan', tunjuk: 'menunjuk',
          pikir: 'berpikir', menoleh: 'menoleh', dengarkan: 'mendengarkan',
          bangkit: 'bangun' }[maksudNama] || null;
        if (maksudNama === 'duduk' && postur === 'berdiri') postur = 'duduk';
      }
      const tahan = gesture ? GESTURE_TAHAN.includes(gesture) : false;
      let progresGesture = 0, amplop = 0;
      if (gesture) {
        const durasi = kd.gestureDurasi || DURASI_GESTURE[gesture] ||
          (tahan ? 1 : 2.2);
        if (kd.gestureT != null) progresGesture = kd.gestureT / durasi;
        else {
          this.aksiT += dt;
          progresGesture = tahan ? 0.5 : this.aksiT / durasi;
          if (!tahan && progresGesture >= 1) {
            kd.gesture = null; gesture = null; this.aksiT = 0;
          }
        }
        if (gesture) amplop = amplopGesture(progresGesture, tahan);
      }

      // --- fisik / gait input ---
      const fk = kd.fisik || null;
      const animasiGerak = this.animasi === 'jalan' || this.animasi === 'lari';
      let bergerak = fk ? !!fk.bergerak : !!this.tujuan;
      let kecepatan = fk ? angka(fk.kecepatan, 0) : kecepatanSim;
      if (!fk && animasiGerak && !this.tujuan) {
        bergerak = true;
        kecepatan = this.animasi === 'lari' ? 3.4 : 1.55;
        this.faseJarakSim += kecepatan * dt;
      }
      const jarakTempuh = (fk && fk.jarakTempuh != null)
        ? fk.jarakTempuh : this.faseJarakSim;
      const lari = this.animasi === 'lari' || (bergerak && kecepatan > 2.3);
      const bicara = !!kd.bicara || this.animasi === 'ngobrol';
      const dudukPostur = ['duduk', 'duduk-lantai', 'duduk-sila',
        'duduk-selonjor', 'jongkok', 'berlutut', 'duduk-sedih'].includes(postur);
      const reachGesture = ['ambil', 'ambil-gelas', 'serahkan',
        'jabat-tangan', 'menangkap'].includes(gesture);
      const adaReach = !!(fk && fk.tanganLokal) || reachGesture;

      // --- state machine: bobot halus idle/jalan/lari/bicara/duduk/reach/gesture
      const targetBobot = {
        jalan: bergerak && !lari ? 1 : 0,
        lari: bergerak && lari ? 1 : 0,
        bicara: bicara ? 1 : 0,
        duduk: dudukPostur && !bergerak ? 1 : 0,
        reach: adaReach ? 1 : 0,
        gesture: gesture ? 1 : 0,
      };
      targetBobot.idle = jepit(1 - Math.max(targetBobot.jalan,
        targetBobot.lari, targetBobot.duduk, targetBobot.gesture), 0, 1);
      for (const k of Object.keys(this.bobot))
        this.bobot[k] = damp(this.bobot[k], targetBobot[k],
          (k === 'jalan' || k === 'lari') ? 7 : 5.5, dt);
      const ampGait = jepit(this.bobot.jalan + this.bobot.lari, 0, 1);

      // --- bangun pose target ---
      const P = poseKosong2D();
      const napas = Math.sin(t * 2.1 + this.seed * 6.28);
      // idle: napas, weight shift pelan, micro sway
      P.akarX += Math.sin(t * 0.55 + this.seed * 9) * 0.022 * this.bobot.idle;
      P.badanZ += Math.sin(t * 0.55 + this.seed * 9) * 0.028 * this.bobot.idle;
      P.kepalaZ += Math.sin(t * 0.42 + this.seed * 7) * 0.035 * this.bobot.idle;
      P.lenganKiriSwing += Math.sin(t * 1.05 + this.seed * 5) * 0.035;
      P.lenganKananSwing += Math.sin(t * 1.05 + 0.6 + this.seed * 5) * 0.035;
      P.squash += napas * 0.006 * (this.bobot.idle + 0.3);

      // gait: kaki analitik dari targetKaki2D — sudut ayun dipilih
      // supaya posisi kaki stance persis di target (anti sliding),
      // lutut menekuk saat swing, pinggul vaulting mengikuti kaki stance
      let faseSiklus = 0;
      if (ampGait > 0.01) {
        const vGait = lari ? 3.2 : 1.55; // bucket: L stabil, fase tak melompat
        const pk = this.data.proporsi.panjangKaki;
        const panjangKaki = (DIM.paha + DIM.betis) * pk;
        // kompres x profil + skala mengecilkan ayunan dunia: kompensasi
        const faktorDepan = lerp(1, this.kompresKini == null
          ? 1 : this.kompresKini, this.profilKini) * this.skala;
        let dropVault = 0;
        for (const [sisiNama, sisi] of [['Kiri', -1], ['Kanan', 1]]) {
          const target = targetKaki2D(jarakTempuh, vGait, sisi);
          if (sisiNama === 'Kiri') faseSiklus = target.fase;
          const tanah = (fk && fk.tanahDi) ? fk.tanahDi(target.x, sisi) : 0;
          const xLokal = target.x / Math.max(0.4, faktorDepan);
          let lutut;
          if (target.stance) {
            lutut = 0.06 + 0.10 * (1 - Math.min(1, Math.abs(target.x) / 0.45));
            const sisa = Math.sqrt(Math.max(0.25,
              panjangKaki * panjangKaki - xLokal * xLokal));
            dropVault = Math.max(dropVault,
              Math.min(0.07, panjangKaki - sisa));
          } else {
            const pSwing = jepit(target.y / (lari ? 0.34 : 0.17), 0, 1);
            lutut = 0.25 + pSwing * (lari ? 1.25 : 0.95);
          }
          // kompensasi lutut: ujung kaki tetap di x target
          const swing = Math.asin(jepit(xLokal / panjangKaki, -0.82, 0.82)) +
            lutut * 0.48;
          P['kaki' + sisiNama + 'Swing'] = lerp(
            P['kaki' + sisiNama + 'Swing'], swing, ampGait);
          P['kaki' + sisiNama + 'Lutut'] = lerp(
            P['kaki' + sisiNama + 'Lutut'], lutut, ampGait);
          P['kaki' + sisiNama + 'Pergelangan'] = lerp(
            P['kaki' + sisiNama + 'Pergelangan'],
            -(swing - lutut) + (target.stance ? 0 : 0.22) +
              tanah * 0.3, ampGait);
          if (sisiNama === 'Kiri') this.kontakKiri = target.stance;
          else this.kontakKanan = target.stance;
        }
        P.akarY += -(dropVault + 0.025) * ampGait +
          (lari ? Math.max(0, Math.sin(faseSiklus * Math.PI * 4)) * 0.04 : 0) *
          ampGait;
        const u = faseSiklus;
        const cosFase = Math.cos(u * Math.PI * 2);
        const sinFase = Math.sin(u * Math.PI * 2);
        P.akarX += sinFase * 0.014 * ampGait;              // weight shift
        P.badanZ += sinFase * 0.035 * ampGait;             // pinggul miring
        P.badanY += cosFase * 0.08 * ampGait;              // bahu berlawanan
        P.kepalaY += -cosFase * 0.05 * ampGait;
        P.badanX += jepit(0.04 + kecepatan * 0.038, 0, 0.24) * ampGait;
        P.squash += Math.cos(u * Math.PI * 4) * 0.018 * ampGait;
        const ampAyun = (lari ? 0.72 : 0.48) * ampGait;
        P.lenganKananSwing = lerp(P.lenganKananSwing, cosFase * ampAyun, ampGait);
        P.lenganKiriSwing = lerp(P.lenganKiriSwing, -cosFase * ampAyun, ampGait);
        const sikuJalan = lari ? 1.05 : 0.42;
        P.lenganKiriSiku = lerp(P.lenganKiriSiku, sikuJalan, ampGait);
        P.lenganKananSiku = lerp(P.lenganKananSiku, sikuJalan, ampGait);
        P.lenganKiriAbd += 0.05 * ampGait;
        P.lenganKananAbd += 0.05 * ampGait;
      } else {
        this.kontakKiri = true;
        this.kontakKanan = true;
      }

      // postur duduk & kawan-kawan
      const fDuduk = this.bobot.duduk;
      this.tidurKini = damp(this.tidurKini || 0,
        ['tiduran', 'berbaring-miring', 'berbaring-tengkurap'].includes(postur)
          ? 1 : 0, 4, dt);
      if (fDuduk > 0.01) {
        const atur = {
          'duduk': { turun: 0.50, swing: 1.42, lutut: 1.48, abd: 0.10, lean: 0.10 },
          'duduk-sedih': { turun: 0.50, swing: 1.42, lutut: 1.48, abd: 0.10, lean: 0.24 },
          'duduk-lantai': { turun: 0.74, swing: 1.12, lutut: 2.05, abd: 0.72, lean: 0.08 },
          'duduk-sila': { turun: 0.74, swing: 1.12, lutut: 2.05, abd: 0.78, lean: 0.06 },
          'duduk-selonjor': { turun: 0.72, swing: 1.50, lutut: 0.08, abd: 0.08, lean: 0.05 },
          'jongkok': { turun: 0.46, swing: 1.85, lutut: 2.15, abd: 0.22, lean: 0.45 },
          'berlutut': { turun: 0.42, swing: 1.40, lutut: 1.50, abd: 0.10, lean: 0.08 },
        }[postur] || { turun: 0.5, swing: 1.42, lutut: 1.48, abd: 0.1, lean: 0.1 };
        P.akarY -= atur.turun * fDuduk;
        for (const sisiNama of ['Kiri', 'Kanan']) {
          const swing = postur === 'berlutut' && sisiNama === 'Kiri'
            ? 0.30 : atur.swing;
          const lutut = postur === 'berlutut' && sisiNama === 'Kiri'
            ? 2.0 : atur.lutut;
          P['kaki' + sisiNama + 'Swing'] = lerp(
            P['kaki' + sisiNama + 'Swing'], swing, fDuduk);
          P['kaki' + sisiNama + 'Lutut'] = lerp(
            P['kaki' + sisiNama + 'Lutut'], lutut, fDuduk);
          P['kaki' + sisiNama + 'Abd'] = lerp(
            P['kaki' + sisiNama + 'Abd'], atur.abd, fDuduk);
          P['kaki' + sisiNama + 'Pergelangan'] = lerp(
            P['kaki' + sisiNama + 'Pergelangan'],
            -(swing - lutut), fDuduk);
        }
        P.badanX += atur.lean * fDuduk;
        if (!gesture) { // tangan istirahat di paha
          setLenganPose(P, -1, 0.48, 0.22, 0.35, 0, fDuduk * 0.85);
          setLenganPose(P, 1, 0.48, 0.22, 0.35, 0, fDuduk * 0.85);
        }
        if (postur === 'duduk-sedih') {
          P.bahuTurun += 0.7 * fDuduk;
          P.kepalaX += 0.35 * fDuduk;
        }
      }
      if (postur === 'bersandar' || postur === 'bersandar-dinding')
        P.badanX -= 0.16;
      else if (postur === 'membungkuk') P.badanX += 0.62;
      else if (postur === 'sedih') { P.bahuTurun += 0.7; P.kepalaX += 0.35; }
      else if (postur === 'berdiri-satu-kaki') {
        P.kakiKiriSwing = 0.5; P.kakiKiriLutut = 1.1; P.badanZ += 0.08;
      }

      // bicara: anggukan kecil + tangan ikut bicara seperlunya
      if (this.bobot.bicara > 0.01) {
        const level = kd.bicaraLevel != null
          ? jepit(kd.bicaraLevel, 0, 1) : 0.45 + 0.3 * Math.sin(t * 6.3);
        P.kepalaX += Math.sin(t * 5.1 + this.seed * 4) * 0.045 *
          this.bobot.bicara;
        P.kepalaZ += Math.sin(t * 2.3) * 0.04 * this.bobot.bicara;
        if (!gesture && !adaReach) {
          const angkat = (0.25 + level * 0.4) * this.bobot.bicara;
          setLenganPose(P, -1, 0.45 + Math.sin(t * 3.7) * 0.12, 0.35, 0.95,
            0, angkat * 0.7);
        }
      }

      // gesture (antisipasi + follow-through via amplop)
      if (gesture) terapkanGesture(P, gesture, amplop, progresGesture, t);
      if (gesture === 'naik-motor' || gesture === 'bersepeda') {
        // kaki menekuk seperti duduk di kendaraan
        P.akarY -= 0.34 * Math.abs(amplop);
        for (const sisiNama of ['Kiri', 'Kanan']) {
          P['kaki' + sisiNama + 'Swing'] = lerp(
            P['kaki' + sisiNama + 'Swing'], 1.25, Math.abs(amplop));
          P['kaki' + sisiNama + 'Lutut'] = lerp(
            P['kaki' + sisiNama + 'Lutut'], 1.35, Math.abs(amplop));
          P['kaki' + sisiNama + 'Abd'] = lerp(
            P['kaki' + sisiNama + 'Abd'], 0.30, Math.abs(amplop));
        }
      }

      // reach: IK tangan ke target kontak dengan arc
      if (adaReach && this.bobot.reach > 0.01) {
        const pl = this.data.proporsi.panjangLengan;
        let targetTangan;
        if (fk && fk.tanganLokal) {
          // tanganLokal app: {depan, atas rel bahu DIM 2.11} -> lokal rig
          targetTangan = {
            x: angka(fk.tanganLokal.depan, 0.4) / this.skala,
            y: (angka(fk.tanganLokal.atas, -0.3) + 2.11 *
              (this.tinggi / 2.6) - this.bahuYDunia) / this.skala,
          };
          if (reachGesture)
            targetTangan.y += Math.sin(Math.PI * jepit(Math.abs(amplop), 0, 1)) * 0.10;
        } else {
          const e = jepit(Math.abs(amplop), 0, 1);
          targetTangan = {
            x: lerp(0.06, 0.58, e),
            y: lerp(-0.80 * pl, -0.28, e) + Math.sin(Math.PI * e) * 0.16,
          };
        }
        const ik = ikDuaSendi2D(targetTangan,
          DIM.lenganAtas * pl, (DIM.lenganBawah + 0.10) * pl, -1);
        const w = this.bobot.reach * 0.92;
        const sisiReach = (fk && fk.duaTangan) ? [-1, 1] : [-1];
        for (const sisi of sisiReach) {
          const aw = sisi > 0 ? 'lenganKiri' : 'lenganKanan';
          P[aw + 'Swing'] = lerp(P[aw + 'Swing'], ik.sudut1, w);
          P[aw + 'Siku'] = lerp(P[aw + 'Siku'], Math.max(0, -ik.sudut2), w);
          P[aw + 'Abd'] = lerp(P[aw + 'Abd'], 0.28, w);
          P[aw + 'SikuZ'] = lerp(P[aw + 'SikuZ'], 0, w);
        }
        if (fk && fk.duaTangan) P.badanX += 0.12 * w;
      }

      // ekspresi -> badan (bahu turun, kepala miring) + lihat
      P.bahuTurun += this.wajah.bahuTurun * 0.8;
      P.kepalaZ += this.wajah.kepalaMiring;
      if (kd.lihatYaw != null) {
        P.kepalaY += jepit(kd.lihatYaw, -1.15, 1.15) * 0.55;
        P.kepalaX += jepit(angka(kd.lihatPitch, 0), -0.5, 0.6) * 0.5;
      }

      // --- haluskan pose (kaki cepat saat gait: anti sliding) ---
      for (const kunci of KUNCI_POSE) {
        if ((kunci.startsWith('kaki') || kunci === 'akarY' ||
             kunci === 'akarX') && ampGait > 0.01) {
          // kaki gait mengikuti fase jarak persis (smoothing = sliding);
          // blend hanya selama ramp ampGait
          this.pose[kunci] = lerp(this.pose[kunci], P[kunci],
            jepit(ampGait * 1.25, 0, 1));
          continue;
        }
        const laju = kunci.startsWith('kaki') ? 11
          : kunci.startsWith('lengan') ? 13
          : kunci === 'akarY' ? 20 : 9;
        this.pose[kunci] = damp(this.pose[kunci], P[kunci], laju, dt);
      }
      const Q = this.pose;
      Q.squash = jepit(Q.squash, -0.12, 0.12);

      // --- directional / billboard ---
      const cam = this.posisiKamera();
      let facing = 1, profil = 0, sideRight = 0;
      if (!this._v3) {
        this._v3 = new this.THREE.Vector3();
        this._q = new this.THREE.Quaternion();
      }
      this.group.getWorldPosition(this._v3);
      this.group.getWorldQuaternion(this._q);
      const arahHadap = new this.THREE.Vector3(0, 0, 1).applyQuaternion(this._q);
      const yawGrup = Math.atan2(arahHadap.x, arahHadap.z);
      if (cam) {
        const dx = cam.x - this._v3.x, dz = cam.z - this._v3.z;
        const dist = Math.max(0.001, Math.hypot(dx, dz));
        const cx = dx / dist, cz = dz / dist;
        const hx = Math.sin(yawGrup), hz = Math.cos(yawGrup);
        facing = hx * cx + hz * cz;
        sideRight = -Math.cos(yawGrup) * cx + Math.sin(yawGrup) * cz;
        profil = Math.abs(sideRight);
        if (sideRight > 0.08) this.flip = 1;
        else if (sideRight < -0.08) this.flip = -1;
        const yawKamera = Math.atan2(dx, dz);
        this.akar.rotation.y = yawKamera - yawGrup +
          (this.mode === 'directional' ? sideRight * 0.16 * profil : 0);
      } else {
        this.akar.rotation.y = 0;
      }
      this.flipKini = damp(this.flipKini, this.flip, 11, dt);
      this.profilKini = damp(this.profilKini, profil, 10, dt);
      this.menghadapKini = damp(this.menghadapKini, Math.abs(facing), 10, dt);
      this.facingKini = damp(this.facingKini == null ? facing : this.facingKini, facing, 10, dt);
      const belakangTarget = this.mode === 'directional'
        ? halus(jepit((-facing - 0.10) / 0.60, 0, 1)) : 0;
      this.belakangKini = damp(this.belakangKini, belakangTarget, 8, dt);
      const flipTanda = this.flipKini < 0 ? -1 : 1;
      // varian arah asetGambar (samping/belakang asli) dengan histeresis
      if (this.punyaGambar) {
        const arahBaru = this.mode !== 'directional' ? 'depan'
          : this.profilKini > 0.62 ? 'samping'
          : belakangTarget > 0.55 ? 'belakang'
          : (this.profilKini < 0.45 && belakangTarget < 0.40) ? 'depan'
          : this.arahKini;
        if (arahBaru !== this.arahKini) {
          this.arahKini = arahBaru;
          this.kunciKepala = null;
          for (const nama of DAFTAR_BAGIAN) {
            const e = this.data.asetGambar[nama];
            if (e && (e.samping || e.belakang)) this.segarkanBagian(nama);
          }
          if (this.data.asetGambar.head) this.segarkanBagian('head');
        }
        // kepala ekspresi potongan user mengikuti ekspresi naskah
        const kunciKepala = this.arahKini + '|' +
          normalisasiEkspresi(kd.ekspresi);
        if (this.kunciKepala !== kunciKepala) {
          this.kunciKepala = kunciKepala;
          if (this.data.asetGambarEkspresi &&
              Object.keys(this.data.asetGambarEkspresi).length)
            this.segarkanBagian('head');
        }
      }
      const kompres = this.mode === 'directional'
        ? 1 - 0.20 * this.profilKini * (this.punyaSamping ? 0.2 : 1) : 1;
      this.kompresKini = kompres;
      const skalaX = (this.mode === 'billboard' ? 1 : this.flipKini) *
        kompres * this.skala * (1 + Q.squash * 0.5);
      this.akar.scale.set(skalaX, this.skala * (1 - Q.squash), this.skala);
      const wSide = this.profilKini;
      const wFace = Math.sqrt(Math.max(0, 1 - wSide * wSide));

      // wajah sembunyi di belakang; rambut belakang; tas/box ke depan
      const belakang = this.belakangKini > 0.5 && this.profilKini < 0.75;
      this.sendi.wajah.visible = !belakang;
      if (this.aksenKepala) this.aksenKepala.grup.visible = !belakang;
      const arahRambut = belakang ? 'belakang' : 'depan';
      if (this.arahRambutKini !== arahRambut) {
        this.arahRambutKini = arahRambut;
        this.segarkanBagian('hair', { arah: arahRambut });
      }
      if (this.propertiObj && this.propertiSlot === 'punggung') {
        this.propertiObj.position.z = this.belakangKini * 0.24;
        const urutan = this.belakangKini > 0.5 ? 15 : 3;
        this.propertiObj.traverse(o => { o.renderOrder = urutan; });
      }
      const meshAks = this.meshBagian.accessory;
      meshAks.position.z = lerp(BAGIAN.accessory.layer * 0.004, 0.10,
        this.belakangKini);
      meshAks.renderOrder = belakang ? 15 : BAGIAN.accessory.layer;
      // near/far lengan-kaki bertukar saat flip
      if (this.flipRenderTerakhir !== flipTanda) {
        this.flipRenderTerakhir = flipTanda;
        const tukar = flipTanda < 0;
        const aturLayer = (nama, layer) => {
          this.meshBagian[nama].renderOrder = layer;
          this.meshBagian[nama].position.z = layer * 0.004;
        };
        // segmen atas selalu di atas segmen bawah: overlap bahu/siku
        // dan pinggul/lutut menutup celah sendi, bukan sebaliknya
        aturLayer('armUpperL', tukar ? 6.5 : 12.5);
        aturLayer('armLowerL', tukar ? 6 : 12);
        aturLayer('handL', tukar ? 7 : 13);
        aturLayer('armUpperR', tukar ? 12.5 : 6.5);
        aturLayer('armLowerR', tukar ? 12 : 6);
        aturLayer('handR', tukar ? 13 : 7);
        aturLayer('legUpperL', tukar ? 7.5 : 8.5);
        aturLayer('legLowerL', tukar ? 7 : 8);
        aturLayer('feetL', tukar ? 8 : 9);
        aturLayer('legUpperR', tukar ? 8.5 : 7.5);
        aturLayer('legLowerR', tukar ? 8 : 7);
        aturLayer('feetR', tukar ? 9 : 8);
      }
      this.sendi.wajah.position.x = this.profilKini * 0.09 *
        (1 - this.belakangKini);

      // --- terapkan pose ke sendi ---
      const S = this.sendi;
      S.pinggul.position.y = lerp(this.pinggulY + Q.akarY, 0.38,
        this.tidurKini);
      S.pinggul.position.x = Q.akarX;
      S.pinggul.rotation.z = Q.badanZ * 0.35 + this.tidurKini * 1.30;
      S.pinggul.rotation.y = -Q.badanY * 0.7 * (1 - wSide * 0.5);
      S.torso.rotation.x = Q.badanX * this.facingKini;
      S.torso.rotation.z = Q.badanZ - Q.badanX * wSide * 0.85;
      S.torso.rotation.y = Q.badanY * (1 - wSide * 0.55);
      const napasSkala = 1 + napas * 0.012 * (this.bobot.idle + 0.4);
      for (const nama of ['torso', 'clothing']) {
        this.meshBagian[nama].scale.x =
          this.data.proporsi.lebarBadan * napasSkala;
        this.meshBagian[nama].scale.y = 1 + (napasSkala - 1) * 0.5;
      }
      const rig = this.data.rig || {};
      for (const sisi of ['L', 'R']) {
        const anchorAktif = this.anchorBahuKini[sisi];
        const anchorBahu = anchorAktif ? anchorAktif[1]
          : rig['armUpper' + sisi] && rig['armUpper' + sisi].anchor
            ? rig['armUpper' + sisi].anchor[1] : DIM.bahuYRel;
        S['bahu' + sisi].position.y = anchorBahu - Q.bahuTurun * 0.07;
      }
      // kepala: pegas lag (follow-through, tanpa overshoot lebay)
      const lag = this.kepalaLag;
      const pegas = 58, redam = 13;
      lag.vx += ((Q.kepalaX - lag.x) * pegas - lag.vx * redam) * dt;
      lag.vy += ((Q.kepalaY - lag.y) * pegas - lag.vy * redam) * dt;
      lag.vz += ((Q.kepalaZ - lag.z) * pegas - lag.vz * redam) * dt;
      lag.x += lag.vx * dt; lag.y += lag.vy * dt; lag.z += lag.vz * dt;
      S.leher.rotation.x = lag.x - this.tidurKini * 0.4;
      S.leher.rotation.y = lag.y * (1 - wSide * 0.45) +
        wSide * 0.10;
      S.kepala.rotation.z = lag.z;
      // secondary: rambut & aksesori terlambat
      const rambutTarget = -Q.badanZ * 0.7 - lag.vz * 0.015 -
        ampGait * Math.sin(faseSiklus * Math.PI * 4) * 0.03;
      this.rambutLag.v += ((rambutTarget - this.rambutLag.z) * 42 -
        this.rambutLag.v * 7.5) * dt;
      this.rambutLag.z += this.rambutLag.v * dt;
      S.rambut.rotation.z = this.rambutLag.z;
      S.rambut.rotation.x = jepit(-lag.vx * 0.02, -0.12, 0.12);
      const aksTarget = -Q.badanZ * 1.1 - ampGait *
        Math.sin(faseSiklus * Math.PI * 2) * 0.05;
      this.aksesoriLag.v += ((aksTarget - this.aksesoriLag.z) * 30 -
        this.aksesoriLag.v * 6) * dt;
      this.aksesoriLag.z += this.aksesoriLag.v * dt;
      meshAks.rotation.z = this.aksesoriLag.z;

      for (const [sisi, sisiNama, tanda] of [['L', 'Kiri', 1], ['R', 'Kanan', -1]]) {
        const swing = Q['lengan' + sisiNama + 'Swing'];
        const abd = Q['lengan' + sisiNama + 'Abd'];
        const siku = Q['lengan' + sisiNama + 'Siku'];
        S['bahu' + sisi].rotation.x = -swing * this.facingKini;
        S['bahu' + sisi].rotation.z = tanda * abd + swing * wSide;
        S['siku' + sisi].rotation.x = -siku * this.facingKini;
        S['siku' + sisi].rotation.z = siku * wSide * 0.92 +
          Q['lengan' + sisiNama + 'SikuZ'];
        S['pergelangan' + sisi].rotation.z =
          Q['lengan' + sisiNama + 'Pergelangan'] - siku * 0.12 +
          Math.sin(t * 2.2 + tanda) * 0.03 * this.bobot.idle;
        const kSwing = Q['kaki' + sisiNama + 'Swing'];
        const kAbd = Q['kaki' + sisiNama + 'Abd'];
        const lutut = Q['kaki' + sisiNama + 'Lutut'];
        const perg = Q['kaki' + sisiNama + 'Pergelangan'];
        S['pangkal' + sisi].rotation.x = -kSwing * this.facingKini;
        S['pangkal' + sisi].rotation.z = tanda * kAbd +
          kSwing * wSide;
        S['lutut' + sisi].rotation.x = lutut * this.facingKini;
        S['lutut' + sisi].rotation.z = -lutut * wSide;
        S['ankle' + sisi].rotation.x = -perg * this.facingKini * 0.9;
        S['ankle' + sisi].rotation.z = perg * wSide * 0.9;
      }
      this.blob.scale.setScalar((this.tinggi / 2.6) *
        (1 - jepit(Q.akarY, 0, 0.6) * 0.35) * (1 + fDuduk * 0.15));
      this.blob.material.opacity = 0.22 - jepit(Q.akarY, 0, 0.6) * 0.12;
      this.blob.position.x = Q.akarX * this.skala;

      // --- properti otomatis + aksen ---
      const propMau = kd.properti !== undefined ? kd.properti
        : (gesture && global.Gesture && global.Gesture.PROPERTI_GESTURE
          ? global.Gesture.PROPERTI_GESTURE[gesture] || null : null);
      this.setProperti(propMau || null);
      if (this.propertiObj && this.propertiSlot === 'tangan')
        this.propertiObj.rotation.x =
          -(S.bahuR.rotation.x + S.sikuR.rotation.x);
      if (this.aksenKepala) {
        try {
          const aksen = global.Gesture && global.Gesture.normalisasiAksen
            ? global.Gesture.normalisasiAksen(kd.aksen, kd.ekspresi)
            : (kd.aksen ? [kd.aksen] : []);
          this.aksenKepala.set(aksen);
          this.aksenKepala.update(t);
        } catch (e) { /* aksen opsional */ }
      }

      // --- wajah: blend ekspresi, kedip, pupil, lip-sync ---
      const bw = 1 - Math.exp(-6 * dt);
      for (const kunci of Object.keys(this.wajahTarget)) {
        if (typeof this.wajahTarget[kunci] === 'number')
          this.wajah[kunci] = (this.wajah[kunci] || 0) +
            (this.wajahTarget[kunci] - (this.wajah[kunci] || 0)) * bw;
      }
      this.mulutBentukKini = this.wajahTarget.mulutBentuk;
      this.kedipT -= dt;
      if (this.kedipT <= 0) {
        this.kedipFase = 0.17;
        this.kedipT = 2.1 + ((this.seed * 7 + t * 0.37) % 1) * 3.0;
      }
      let faktorKedip = 1;
      if (this.kedipFase > 0) {
        this.kedipFase -= dt;
        faktorKedip = Math.max(0.04,
          Math.abs(this.kedipFase / 0.17 - 0.5) * 2);
      }
      // pupil: lirikan eksplisit > lihatYaw > ekspresi + wander mikro
      let pupilTargetX = this.wajah.pupilX, pupilTargetY = this.wajah.pupilY;
      if (kd.lirikan) {
        pupilTargetX = jepit(kd.lirikan[0] || 0, -1, 1);
        pupilTargetY = jepit(kd.lirikan[1] || 0, -1, 1);
      } else if (kd.lihatYaw != null) {
        pupilTargetX = jepit(kd.lihatYaw * 1.4, -1, 1);
        pupilTargetY = jepit(angka(kd.lihatPitch, 0) * 1.4, -1, 1);
      } else if (this.kualitas !== 'rendah') {
        pupilTargetX += Math.sin(t * 0.9 + Math.sin(t * 0.31) * 3 +
          this.seed * 8) * 0.16;
        pupilTargetY += Math.sin(t * 0.63 + 1.7 + this.seed * 5) * 0.08;
      }
      this.pupilKini = this.pupilKini || { x: 0, y: 0 };
      this.pupilKini.x = damp(this.pupilKini.x, pupilTargetX, 13, dt);
      this.pupilKini.y = damp(this.pupilKini.y, pupilTargetY, 13, dt);
      // lip-sync
      let mulutBukaTarget = this.wajah.mulutBuka;
      let mulutBentukEfektif = this.mulutBentukKini;
      if (bicara) {
        let buka = null, gigi = 0;
        if (global.Gesture && global.Gesture.bentukMulutBicara) {
          const bm = global.Gesture.bentukMulutBicara(kd.bicaraTeks,
            kd.bicaraProgres, t, kd.bicaraLevel);
          buka = bm.mulutBuka; gigi = bm.gigi;
        } else if (kd.bicaraLevel != null) {
          buka = 0.12 + jepit(kd.bicaraLevel, 0, 1) * 0.85;
        } else {
          const teks = String(kd.bicaraTeks || 'halo warga kampung');
          const pos = kd.bicaraProgres != null
            ? jepit(kd.bicaraProgres, 0, 0.999) : (t * 0.14) % 1;
          const huruf = teks[Math.floor(pos * teks.length)] || 'a';
          buka = { a: 0.8, i: 0.32, u: 0.48, e: 0.5, o: 0.68 }[huruf] ||
            (/[\s.,!?]/.test(huruf) ? 0.04 : 0.38);
          gigi = huruf === 'i' || huruf === 's' ? 1 : 0;
        }
        mulutBukaTarget = Math.max(this.wajah.mulutBuka * 0.35, buka);
        mulutBentukEfektif = gigi > 0.5 ? 'teeth'
          : mulutBukaTarget > 0.55 ? 'open'
          : mulutBukaTarget > 0.22 ? 'small' : 'closed';
      }
      this.mulutBukaKini = damp(this.mulutBukaKini == null
        ? this.wajah.mulutBuka : this.mulutBukaKini, mulutBukaTarget, 18, dt);
      // kuantisasi -> texture wajah hanya diganti bila hash berubah
      const q = (v, langkah) => Math.round(v / langkah) * langkah;
      const mikro = this.kualitas === 'rendah' ? 0
        : Math.sin(t * 1.7 + this.seed * 11) * 0.03;
      const wajahSvg = {
        mataBuka: q(this.wajah.mataBuka * faktorKedip, 0.1),
        alisY: q(this.wajah.alisY + mikro, 0.2),
        alisMiring: q(this.wajah.alisMiring, 0.25),
        pupilX: q(this.pupilKini.x, 0.25),
        pupilY: q(this.pupilKini.y, 0.25),
        mulutBentuk: mulutBentukEfektif,
        mulutBuka: q(this.mulutBukaKini, 0.1),
        rona: q(this.wajah.rona, 0.25),
        airMata: q(this.wajah.airMata, 0.25),
        arah: arahRambut,
      };
      const kunciBagian = {
        eyeL: [wajahSvg.mataBuka, wajahSvg.pupilX, wajahSvg.pupilY, wajahSvg.airMata],
        eyeR: [wajahSvg.mataBuka, wajahSvg.pupilX, wajahSvg.pupilY, wajahSvg.airMata],
        browL: [wajahSvg.alisY, wajahSvg.alisMiring],
        browR: [wajahSvg.alisY, wajahSvg.alisMiring],
        mouth: [wajahSvg.mulutBentuk, wajahSvg.mulutBuka],
        nose: [wajahSvg.rona],
      };
      if (this.punyaGambar && this.data.sembunyikanTanpaGambar)
        this.meshBagian.mouth.visible =
          bicara && this.mulutBukaKini > 0.10 && !belakang;
      for (const nama of BAGIAN_WAJAH) {
        if (this.punyaGambar && this.data.sembunyikanTanpaGambar &&
            nama !== 'mouth') continue;
        const kunci = kunciBagian[nama].join('|');
        if (this.kunciWajah[nama] !== kunci) {
          this.kunciWajah[nama] = kunci;
          this.segarkanBagian(nama, wajahSvg);
        }
      }
      return true;
    }
  }

  // ================= API muat / buat =================
  function buatKarakter(data, opsi) {
    return new Karakter2DKarakter(data, opsi);
  }
  /*
   * muat(idAtauObjek, opsi) -> Promise<karakter>
   * string: preset bawaan -> library localStorage -> fetch
   *   (opsi.baseUrl || 'assets/characters')/<id>/character.json
   * objek: data character.json langsung.
   */
  async function muat(idAtauObjek, opsi) {
    opsi = opsi || {};
    let data = null;
    if (typeof idAtauObjek === 'string') {
      const id = idAtauObjek;
      if (PRESET[id]) data = salin(PRESET[id]);
      else {
        const dariLibrary = cariDiLibrary(
          opsi.library || muatLibrary(opsi.storage), id);
        if (dariLibrary) data = salin(dariLibrary);
        else if (typeof fetch !== 'undefined') {
          const base = opsi.baseUrl || 'assets/characters';
          const url = base.replace(/\/$/, '') + '/' + id + '/character.json';
          const respon = await fetch(url);
          if (!respon.ok)
            throw new Error('Karakter2D.muat: ' + url + ' -> ' + respon.status);
          data = await respon.json();
        } else {
          throw new Error('Karakter2D.muat: karakter tidak dikenal: ' + id);
        }
      }
      opsi = Object.assign({}, opsi, { varian: id });
    } else if (idAtauObjek && typeof idAtauObjek === 'object') {
      data = idAtauObjek;
    } else {
      throw new Error('Karakter2D.muat: butuh id string atau objek karakter');
    }
    const karakter = buatKarakter(data, opsi);
    karakter.varian = opsi.varian || karakter.data.id;
    return karakter;
  }
  function daftarPreset() {
    return Object.keys(PRESET).map(id => ({ id, nama: PRESET[id].nama }));
  }

  const Karakter2D = {
    VERSI_SCHEMA, KUNCI_LIBRARY, RADIUS_KAPSUL, BAGIAN, DAFTAR_BAGIAN,
    BAGIAN_WAJAH, DIM, EKSPRESI, ALIAS_EKSPRESI, MULUT, MODEL, PRESET,
    POSTUR, DURASI_GESTURE, GESTURE_TAHAN,
    normalisasiEkspresi, parameterEkspresi,
    validasiKarakter, migrasiKarakter, buatKarakterBaru, duplikatKarakter,
    tambahKeLibrary, perbaruiDiLibrary, hapusDariLibrary, cariDiLibrary,
    daftarLibrary, muatLibrary, simpanLibrary,
    ikDuaSendi2D, panjangLangkah2D, targetKaki2D,
    svgBagian, substitusiWarna, pilihKepalaEkspresi,
    buatKarakter, muat, daftarPreset, Karakter2DKarakter,
    // internal untuk uji/diagnostik
    _cacheTekstur: cacheTekstur, _amplopGesture: amplopGesture,
  };
  if (typeof module !== 'undefined' && module.exports)
    module.exports = Karakter2D;
  global.Karakter2D = Karakter2D;
})(typeof window !== 'undefined' ? window : globalThis);
