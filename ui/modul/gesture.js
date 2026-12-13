/*
 * Gesture — mesin pose bersama untuk karakter Blok & Stickman.
 *
 * Satu pose = kamus sudut sendi (radian). Konvensi tanda (karakter
 * menghadap +Z):
 *   bahu/pangkal .x negatif = anggota badan terangkat ke depan
 *   siku .x negatif = lengan bawah menekuk ke depan/atas
 *   lutut .x positif = betis menekuk ke belakang
 *   badan/kepala .x positif = membungkuk/menunduk ke depan
 *   lenganKiri = sisi +X (kiri karakter), lenganKanan = sisi -X
 *   .z pada lengan/kaki = jumlah membuka ke luar (adapter yang memberi tanda)
 *
 * Keadaan karakter: { animasi, postur, gesture, gestureT, gestureDurasi,
 *                     ekspresi }
 *   animasi  : idle | jalan | lari | ngobrol
 *   postur   : berdiri | duduk | duduk-lantai | bersandar | membungkuk |
 *              berlutut | tiduran | sedih | duduk-sedih
 *   gesture  : lihat GESTURE (sekali jalan) + TAHAN (ditahan sampai diganti)
 *   ekspresi : 50 ekspresi lembar referensi + ekspresi klasik (lihat EKSPRESI)
 *   aksen    : zzz | bingung | kaget | marah | bintang | gemetar | dll
 *
 * Pakai: const pose = Gesture.hitung(keadaan, waktu, fase, amp);
 * Karakter menghaluskan (blend) pose saat ini menuju pose target tiap
 * frame, jadi transisi antar postur/gesture melebur, tidak patah.
 */
(function (global) {
  'use strict';

  const jepit = (v, a, b) => Math.max(a, Math.min(b, v));
  const halus = t => { t = jepit(t, 0, 1); return t * t * (3 - 2 * t); };
  // amplop gesture sekali jalan: naik halus, tahan, turun halus
  const amplop = p => halus(Math.min(p * 2.1, (1 - p) * 2.1, 1)); // naik/turun pelan

  const KUNCI = [
    'akarY', 'akarX', 'akarRotX', 'akarRotZ', 'squash',
    'badanX', 'badanY', 'badanZ', 'kepalaX', 'kepalaY', 'kepalaZ',
    'bahuKiriX', 'bahuKiriZ', 'sikuKiriX', 'pergelanganKiriX',
    'bahuKananX', 'bahuKananZ', 'sikuKananX', 'pergelanganKananX',
    'kakiKiriX', 'kakiKiriZ', 'lututKiriX', 'pergelanganKakiKiriX',
    'kakiKananX', 'kakiKananZ', 'lututKananX', 'pergelanganKakiKananX',
  ];
  function poseKosong() { const p = {}; for (const k of KUNCI) p[k] = 0; return p; }

  // durasi bawaan gesture sekali jalan (detik)
  const GESTURE = {
    'lambai': 1.6, 'lambai-pelan': 2.6, 'menunjuk': 2.0,
    'usap-air-mata': 3.2, 'tutup-wajah': 3.6, 'pegang-dada': 3.4,
    'angkat-bahu': 1.8, 'tepuk-bahu': 1.8, 'serahkan': 2.4,
    'garuk-kepala': 2.8, 'ambil': 2.2, 'ambil-gelas': 2.4, 'menengadah': 3.6, 'tunduk': 3.4,
    'angguk': 1.5, 'angguk-lemah': 2.2, 'geleng': 1.6, 'geleng-pelan': 2.6,
    'lompat': 0.9, 'acung-jempol': 1.8, 'tepuk-tangan': 2.0,
    'usap-dada': 3.4, 'tangan-di-pipi': 3.4,
    // keseharian
    'makan': 3.0, 'minum': 2.6, 'menyapu': 3.2, 'mengepel': 3.2,
    'mencuci': 3.0, 'memasak': 3.2, 'mengangkat-barang': 2.6,
    'berhitung-uang': 3.0, 'menimbang': 2.8, 'memotong': 2.8,
    'menjahit': 3.2, 'menyiram-tanaman': 3.2, 'memberi-makan': 2.8,
    'menulis': 3.2,
    // sosial
    'jabat-tangan': 2.4, 'tos': 1.4, 'peluk': 2.8, 'cium-tangan': 2.8,
    'membungkuk-hormat': 2.4, 'lambai-dua-tangan': 2.2, 'jempol-dua': 2.0,
    'jari-hati': 2.2, 'mengajak': 2.2, 'menolak': 1.8,
    'mengiyakan-semangat': 1.8, 'geleng-keras': 1.6, 'tepuk-jidat': 2.4,
    'tutup-mulut-kaget': 2.8, 'bisik-bisik': 3.2,
    // emosi / aksi
    'lompat-kegirangan': 1.8, 'joget': 3.6, 'jatuh-tersandung': 2.2,
    'bangun': 2.0, 'mendorong': 2.6, 'menarik': 2.6,
    'menendang-bola': 1.6, 'menangkap': 1.8, 'melempar': 1.8,
    'memanjat': 3.2, 'mengintip': 2.8, 'bersembunyi': 2.8,
    'menunjuk-langit': 2.4, 'melihat-jam': 2.2, 'menunggu-gelisah': 3.6,
    'mondar-mandir': 4.0,
    // ibadah / adat
    'salam': 2.6, 'sungkem': 3.2,
  };
  // gesture yang ditahan selama belum diganti gesture/postur lain
  const TAHAN = ['tangan-belakang', 'tangan-saku', 'pegang-cangkir',
    'berdoa', 'silang-tangan', 'tangan-di-lutut', 'pegang-kentongan',
    'mengetik-hp', 'menelepon', 'membaca', 'naik-motor', 'bersepeda',
    'mendorong-gerobak', 'mengendap', 'berlari-panik',
    'sujud', 'rukuk', 'pegang-sapu', 'pegang-payung', 'pegang-tas',
    'pegang-senter', 'pegang-bola', 'pegang-buku', 'pegang-hp',
    'menunggu', 'mendengarkan', 'berpikir', 'gugup', 'melihat-sekitar',
    'menoleh', 'melihat-benda'];
  const POSTUR = ['berdiri', 'duduk', 'duduk-lantai', 'duduk-sila',
    'duduk-selonjor', 'jongkok', 'setengah-berdiri', 'bersandar',
    'bersandar-dinding', 'membungkuk', 'berlutut', 'tiduran',
    'berbaring-miring', 'berbaring-tengkurap', 'berdiri-satu-kaki',
    'sedih', 'duduk-sedih'];
  // 50 ekspresi lembar referensi user, dikelompokkan persis seperti lembarnya,
  // ditambah ekspresi klasik lama agar naskah lama tetap kompatibel.
  const EKSPRESI_KELOMPOK = {
    'Ekspresi Dasar': ['netral', 'senang', 'tersenyum', 'menyeringai',
      'mata-tertutup', 'malu', 'datar', 'sedih', 'menangis', 'kaget'],
    'Emosi Lainnya': ['marah', 'kesal', 'jengkel', 'panik', 'takut', 'cemas',
      'curiga', 'sinis', 'skeptis', 'mager'],
    'Ekspresi Detail': ['pusing', 'lelah', 'mengantuk', 'bingung', 'heran',
      'terkejut-ringan', 'terkejut-berat', 'malu-banget', 'deg-degan',
      'takut-banget'],
    'Ekspresi Sosial': ['senyum-malu', 'canggung', 'terima-kasih', 'menunjuk',
      'mengangguk', 'menggeleng', 'kekeh', 'senyum-sombong', 'sungkan', 'dingin'],
    'Ekspresi Ekstrem': ['teriak', 'sakit', 'muntah', 'kesakitan', 'meringis',
      'nangis-histeris', 'takut-parah', 'shock', 'pingsan', 'mati'],
    'Klasik': ['senyum', 'senyum-lebar', 'tertawa', 'terharu', 'bangga',
      'jijik', 'berharap', 'lega', 'cemburu', 'sombong', 'pasrah'],
  };
  const EKSPRESI = [...new Set(Object.values(EKSPRESI_KELOMPOK).flat())];
  const EKSPRESI_ALIAS = {
    'ngantuk': 'mengantuk', 'nangis': 'menangis',
    'nangis-banget': 'nangis-histeris', 'senyum-lebar-banget': 'menyeringai',
    'mata-merem': 'mata-tertutup', 'terkejut': 'terkejut-ringan',
    'malu-sekali': 'malu-banget', 'takut-sekali': 'takut-banget',
  };
  const AKSEN = ['keringat', 'air-mata', 'gemetar', 'marah', 'bingung',
    'rasa-malu', 'panik', 'kaget', 'tanda-seru', 'bintang', 'zzz'];
  const AKSEN_ALIAS = {
    'tanda-tanya': 'bingung', 'tanya': 'bingung', '?': 'bingung',
    'seru': 'tanda-seru', '!': 'tanda-seru', 'petir': 'kaget',
    'urat-marah': 'marah', 'urat': 'marah', 'tidur': 'zzz',
    'kilau': 'bintang', 'malu': 'rasa-malu',
  };
  // aksen simbol yang otomatis muncul di atas kepala per ekspresi
  const AKSEN_EKSPRESI = {
    'mengantuk': ['zzz'], 'bingung': ['bingung'], 'heran': ['tanda-seru'],
    'terkejut-ringan': ['tanda-seru'], 'terkejut-berat': ['panik'],
    'kaget': ['tanda-seru'], 'shock': ['panik'], 'marah': ['marah'],
    'kesal': ['marah'], 'jengkel': ['marah'], 'cemburu': ['marah'],
    'dingin': ['bintang'], 'bangga': ['bintang'], 'berharap': ['bintang'],
    'pusing': ['gemetar'], 'panik': ['gemetar'], 'deg-degan': ['gemetar'],
    'takut-banget': ['gemetar'], 'takut-parah': ['gemetar'],
  };
  function normalisasiEkspresi(nama) {
    const n = String(nama || 'netral').toLowerCase();
    return EKSPRESI_ALIAS[n] || n;
  }
  // nilai undefined = otomatis dari ekspresi; null = tanpa aksen;
  // string/array = aksen eksplisit dari naskah/katalog.
  function normalisasiAksen(nilai, ekspresi) {
    if (nilai === undefined)
      return [...(AKSEN_EKSPRESI[normalisasiEkspresi(ekspresi)] || [])];
    if (nilai === null || nilai === false) return [];
    const daftar = Array.isArray(nilai) ? nilai : [nilai];
    return [...new Set(daftar.map(a => {
      const n = String(a).toLowerCase();
      return AKSEN_ALIAS[n] || n;
    }).filter(a => AKSEN.includes(a)))];
  }
  // properti yang otomatis muncul di tangan saat gesture dipakai
  const PROPERTI_GESTURE = {
    'makan': 'piring', 'minum': 'cangkir', 'pegang-cangkir': 'cangkir',
    'menyapu': 'sapu', 'pegang-sapu': 'sapu', 'mengepel': 'pel',
    'mencuci': 'ember', 'memasak': 'wajan', 'mengangkat-barang': 'kardus',
    'mengetik-hp': 'hp', 'pegang-hp': 'hp', 'menelepon': 'hp',
    'membaca': 'buku', 'pegang-buku': 'buku', 'menulis': 'pensil',
    'berhitung-uang': 'uang', 'menimbang': 'timbangan',
    'memotong': 'pisau', 'menjahit': 'kain',
    'menyiram-tanaman': 'gembor', 'memberi-makan': 'mangkuk-pakan',
    'pegang-kentongan': 'kentongan', 'pegang-payung': 'payung',
    'pegang-tas': 'tas', 'pegang-senter': 'senter',
    'pegang-bola': 'bola', 'menendang-bola': 'bola',
    'menangkap': 'bola', 'melempar': 'bola',
    'naik-motor': 'motor', 'bersepeda': 'sepeda',
    'mendorong-gerobak': 'gerobak',
  };
  // + properti potongan gambar user (slot tangan/kepala/torso/pinggul/
  // punggung di properti.js) yang bisa disebut field "properti" naskah
  const PROPERTI = [...new Set([...Object.values(PROPERTI_GESTURE),
    'teko', 'tas-pasar', 'helm', 'topi', 'topi-ronda', 'helm-hijau',
    'jas-hujan', 'sarung', 'peci'])];
  // katalog untuk panel maker (kelompok -> nama gesture/postur)
  const KATALOG = {
    'Keseharian': ['makan', 'minum', 'menyapu', 'mengepel', 'mencuci',
      'memasak', 'mengangkat-barang', 'mendorong-gerobak', 'naik-motor',
      'bersepeda', 'mengetik-hp', 'menelepon', 'membaca', 'menulis',
      'berhitung-uang', 'menimbang', 'memotong', 'menjahit',
      'menyiram-tanaman', 'memberi-makan'],
    'Sosial': ['lambai', 'lambai-pelan', 'lambai-dua-tangan', 'jabat-tangan',
      'tos', 'peluk', 'cium-tangan', 'membungkuk-hormat', 'tepuk-tangan',
      'acung-jempol', 'jempol-dua', 'jari-hati', 'mengajak', 'menolak',
      'mengiyakan-semangat', 'angguk', 'angguk-lemah', 'geleng',
      'geleng-pelan', 'geleng-keras', 'angkat-bahu', 'garuk-kepala',
      'tepuk-jidat', 'tutup-mulut-kaget', 'bisik-bisik', 'tepuk-bahu',
      'serahkan', 'menunjuk'],
    'Emosi & Aksi': ['lompat', 'lompat-kegirangan', 'joget', 'berlari-panik',
      'jatuh-tersandung', 'bangun', 'mendorong', 'menarik',
      'menendang-bola', 'menangkap', 'melempar', 'memanjat', 'mengintip',
      'bersembunyi', 'mengendap', 'menunjuk-langit', 'melihat-jam',
      'menunggu-gelisah', 'mondar-mandir', 'usap-air-mata', 'tutup-wajah',
      'pegang-dada', 'usap-dada', 'menengadah', 'tunduk', 'tangan-di-pipi'],
    'Ibadah & Adat': ['berdoa', 'sujud', 'rukuk', 'salam', 'sungkem'],
    'Natural': ['menunggu', 'mendengarkan', 'berpikir', 'gugup',
      'melihat-sekitar', 'menoleh', 'melihat-benda'],
    'Ditahan': ['tangan-belakang', 'tangan-saku', 'pegang-cangkir',
      'silang-tangan', 'tangan-di-lutut', 'pegang-kentongan', 'pegang-sapu',
      'pegang-payung', 'pegang-tas', 'pegang-senter', 'pegang-bola',
      'pegang-buku', 'pegang-hp'],
  };

  function terapkanPostur(p, postur, t, sedih) {
    const napas = Math.sin(t * (sedih ? 1.5 : 2.1));
    switch (postur) {
      case 'duduk': case 'duduk-sedih': {
        const s = postur === 'duduk-sedih' || sedih;
        p.akarY = -0.62;
        p.kakiKiriX = p.kakiKananX = -1.45;
        p.kakiKiriZ = p.kakiKananZ = 0.1;
        p.lututKiriX = 1.52 + Math.sin(t * 1.7) * 0.05;      // kaki goyang halus
        p.lututKananX = 1.52 + Math.sin(t * 1.7 + 1.4) * 0.05;
        p.pergelanganKakiKiriX = -0.07; p.pergelanganKakiKananX = -0.07;
        p.badanX = s ? 0.14 : 0.08;                            // membungkuk sedih
        p.kepalaX = s ? 0.15 : 0.03;
        p.bahuKiriX = p.bahuKananX = -0.6;                     // tangan di pangkuan/lutut
        p.sikuKiriX = p.sikuKananX = -0.38;
        p.bahuKiriZ = p.bahuKananZ = 0.1;
        if (s) { p.badanX += napas * 0.03; p.kepalaZ = 0.06; }
        break;
      }
      case 'duduk-lantai': {
        p.akarY = -0.92;
        p.kakiKiriX = p.kakiKananX = -1.25;
        p.kakiKiriZ = p.kakiKananZ = 0.75;                     // bersila
        p.lututKiriX = p.lututKananX = 2.15;
        p.badanX = sedih ? 0.3 : 0.08;
        p.kepalaX = sedih ? 0.4 : 0.04;
        p.bahuKiriX = p.bahuKananX = -0.55;
        p.sikuKiriX = p.sikuKananX = -0.5;
        p.bahuKiriZ = p.bahuKananZ = 0.22;
        break;
      }
      case 'bersandar': {
        p.badanX = -0.14; p.kepalaX = -0.08;
        p.kakiKananX = 0.16; p.lututKananX = 0.3;              // satu kaki menyilang santai
        p.kakiKananZ = 0.14;
        p.bahuKiriX = p.bahuKananX = -0.32;                    // lengan menyilang
        p.sikuKiriX = p.sikuKananX = -1.85;
        p.bahuKiriZ = p.bahuKananZ = -0.28;
        break;
      }
      case 'membungkuk': {
        p.badanX = 0.72; p.kepalaX = 0.25;
        p.bahuKiriX = p.bahuKananX = -0.25;
        p.sikuKiriX = p.sikuKananX = -0.2;
        p.lututKiriX = p.lututKananX = 0.22;
        p.akarY = -0.12;
        break;
      }
      case 'berlutut': {
        p.akarY = -0.78;
        p.kakiKiriX = p.kakiKananX = -0.12;
        p.lututKiriX = p.lututKananX = 2.25;
        p.pergelanganKakiKiriX = p.pergelanganKakiKananX = 0.9;
        p.badanX = sedih ? 0.38 : 0.16;
        p.kepalaX = sedih ? 0.45 : 0.18;
        p.bahuKiriX = p.bahuKananX = -0.6;                     // tangan di paha
        p.sikuKiriX = p.sikuKananX = -0.35;
        break;
      }
      case 'tiduran': {
        p.akarY = 0.08; p.akarRotZ = 1.45;                    // miring berbaring
        p.kakiKiriX = -0.35; p.lututKiriX = 0.55;
        p.kakiKananX = -0.1; p.lututKananX = 0.3;
        p.bahuKiriX = -0.5; p.sikuKiriX = -2.2;                // tangan menyangga kepala
        p.bahuKananX = -0.3; p.sikuKananX = -0.6;
        p.kepalaZ = -0.25;
        break;
      }
      case 'sedih': {
        p.badanX = 0.15 + napas * 0.015;                       // bahu turun sedikit
        p.kepalaX = 0.18; p.kepalaZ = 0.04;
        p.bahuKiriX = p.bahuKananX = -0.12;
        p.bahuKiriZ = p.bahuKananZ = 0.02;                     // lengan menggantung lemas
        p.sikuKiriX = p.sikuKananX = -0.18;
        p.lututKiriX = p.lututKananX = 0.1;
        p.akarY = -0.06;
        break;
      }
      case 'duduk-sila': {
        p.akarY = -0.92;
        p.kakiKiriX = p.kakiKananX = -1.25;
        p.kakiKiriZ = p.kakiKananZ = 0.75;
        p.lututKiriX = p.lututKananX = 2.15;
        p.badanX = 0.06; p.kepalaX = 0.03;
        p.bahuKiriX = p.bahuKananX = -0.5;
        p.sikuKiriX = p.sikuKananX = -0.55;
        p.bahuKiriZ = p.bahuKananZ = 0.25;
        break;
      }
      case 'duduk-selonjor': {
        p.akarY = -0.95;
        p.kakiKiriX = p.kakiKananX = -1.5;
        p.kakiKiriZ = p.kakiKananZ = 0.12;
        p.lututKiriX = p.lututKananX = 0.12;
        p.pergelanganKakiKiriX = p.pergelanganKakiKananX = -0.5;
        p.badanX = -0.1 + napas * 0.015; p.kepalaX = -0.04;
        p.bahuKiriX = p.bahuKananX = 0.35;                    // tangan menyangga di belakang
        p.sikuKiriX = p.sikuKananX = -0.15;
        p.bahuKiriZ = p.bahuKananZ = 0.35;
        break;
      }
      case 'jongkok': {
        p.akarY = -0.72;
        p.kakiKiriX = p.kakiKananX = -2.05;
        p.kakiKiriZ = p.kakiKananZ = 0.32;
        p.lututKiriX = p.lututKananX = 2.3;
        p.pergelanganKakiKiriX = p.pergelanganKakiKananX = -0.25;
        p.badanX = 0.5; p.kepalaX = -0.18;
        p.bahuKiriX = p.bahuKananX = -0.75;                   // lengan di lutut
        p.sikuKiriX = p.sikuKananX = -0.35;
        p.bahuKiriZ = p.bahuKananZ = 0.3;
        p.badanZ = Math.sin(t * 0.9) * 0.02;
        break;
      }
      case 'setengah-berdiri': {
        p.akarY = -0.34;
        p.kakiKiriX = -0.5; p.lututKiriX = 0.75;
        p.kakiKananX = 0.28; p.lututKananX = 0.45;
        p.badanX = 0.42; p.kepalaX = -0.12;
        p.bahuKiriX = p.bahuKananX = -0.45;
        p.sikuKiriX = p.sikuKananX = -0.5;
        break;
      }
      case 'bersandar-dinding': {
        p.badanX = -0.16; p.kepalaX = -0.1; p.kepalaZ = 0.08;
        p.kakiKiriX = -0.22; p.lututKiriX = 0.35;              // satu kaki menekuk ke dinding
        p.kakiKananX = 0.05;
        p.bahuKiriX = p.bahuKananX = -0.35;                    // lengan menyilang
        p.sikuKiriX = p.sikuKananX = -1.95;
        p.bahuKiriZ = p.bahuKananZ = -0.3;
        p.badanZ = Math.sin(t * 0.7) * 0.015;
        break;
      }
      case 'berbaring-miring': {
        p.akarY = 0.08; p.akarRotZ = 1.45;
        p.kakiKiriX = -0.5; p.lututKiriX = 0.8;
        p.kakiKananX = -0.18; p.lututKananX = 0.4;
        p.bahuKiriX = -0.55; p.sikuKiriX = -2.25;
        p.bahuKananX = -0.35; p.sikuKananX = -0.7;
        p.kepalaZ = -0.28;
        p.badanX = napas * 0.02;
        break;
      }
      case 'berbaring-tengkurap': {
        p.akarY = -0.55; p.akarRotX = 1.5;
        p.kakiKiriX = 0.08; p.lututKiriX = 0.5 + Math.sin(t * 2.4) * 0.35;  // kaki menendang santai
        p.kakiKananX = 0.08; p.lututKananX = 0.5 + Math.sin(t * 2.4 + Math.PI) * 0.35;
        p.bahuKiriX = -1.15; p.sikuKiriX = -0.9;               // siku menyangga
        p.bahuKananX = -1.15; p.sikuKananX = -0.9;
        p.bahuKiriZ = p.bahuKananZ = 0.4;
        p.kepalaX = -0.55;                                     // kepala mendongak dari lantai
        break;
      }
      case 'berdiri-satu-kaki': {
        p.kakiKananX = -0.85; p.lututKananX = 1.55;            // kaki kanan terangkat menekuk
        p.kakiKananZ = 0.25;
        p.badanZ = 0.09 + Math.sin(t * 1.8) * 0.045;           // goyang menjaga seimbang
        p.akarX = 0.05;
        p.bahuKiriZ = 0.75 + Math.sin(t * 1.8) * 0.14;         // lengan direntangkan
        p.bahuKananZ = 0.75 - Math.sin(t * 1.8) * 0.14;
        p.sikuKiriX = p.sikuKananX = -0.25;
        p.kepalaZ = -0.07;
        break;
      }
      default: break; // berdiri: idle hidup ditambah di hitung()
    }
  }

  function terapkanGesture(p, nama, e, t) {
    // e = amplop 0..1; semua offset dikali e supaya masuk/keluar halus
    switch (nama) {
      case 'lambai':
        p.bahuKananX -= 1.62 * e; p.bahuKananZ += 0.18 * e; p.sikuKananX -= 0.55 * e; // lambai setinggi bahu, bukan ke atas kepala
        p.sikuKananX += (Math.sin(t * 5.5) * 0.32 - 0.2) * e;
        p.kepalaZ += 0.05 * e;
        break;
      case 'lambai-pelan':                                     // dadah perpisahan, pelan & berat
        p.bahuKananX -= 1.5 * e; p.bahuKananZ += 0.22 * e; p.sikuKananX -= 0.6 * e;
        p.sikuKananX += (Math.sin(t * 3.4) * 0.4 - 0.3) * e;
        p.kepalaX += 0.14 * e; p.badanX += 0.08 * e;
        break;
      case 'menunjuk':
        p.bahuKananX -= 1.5 * e; p.sikuKananX += 0.3 * e;      // siku lurus menunjuk
        p.badanY -= 0.18 * e; p.kepalaY -= 0.15 * e;
        break;
      case 'usap-air-mata':
        // Menangis natural: mata berkaca, menunduk, diam. Tangan TIDAK
        // naik ke wajah — hanya bergerak sangat kecil di pangkuan lalu
        // kembali diam (keluhan user: tangan terangkat saat menangis aneh).
        p.bahuKananX -= 0.22 * e; p.sikuKananX -= 0.45 * e;
        p.bahuKananZ -= 0.1 * e;
        p.pergelanganKananX += Math.sin(t * 1.4) * 0.05 * e;
        p.kepalaX += 0.16 * e; p.kepalaZ += 0.04 * e; p.badanX += 0.06 * e;
        p.bahuKiriZ -= 0.03 * e; p.bahuKananZ -= 0.03 * e;
        break;
      case 'tutup-wajah':
        // Sama: tidak ada tangan menutup wajah. Kepala menunduk dalam,
        // kedua tangan bertumpu rendah di pangkuan/lutut.
        p.bahuKiriX -= 0.45 * e; p.bahuKananX -= 0.45 * e;
        p.sikuKiriX -= 0.35 * e; p.sikuKananX -= 0.35 * e;
        p.bahuKiriZ -= 0.12 * e; p.bahuKananZ -= 0.12 * e;
        p.kepalaX += 0.24 * e; p.badanX += 0.1 * e;
        break;
      case 'pegang-dada': // tangan rendah di perut/dada bawah, eksplisit saja
        p.bahuKananX -= 0.38 * e; p.sikuKananX -= 1.2 * e;
        p.bahuKananZ -= 0.22 * e;
        p.kepalaX += 0.12 * e; p.badanX += 0.05 * e;
        break;
      case 'usap-dada':
        p.bahuKananX -= 0.38 * e; p.sikuKananX -= 1.15 * e;
        p.bahuKananZ -= 0.22 * e;
        p.pergelanganKananX += Math.sin(t * 1.8) * 0.14 * e;
        p.kepalaX += 0.1 * e;
        break;
      case 'angkat-bahu':
        p.bahuKiriZ += 0.32 * e; p.bahuKananZ += 0.32 * e;
        p.sikuKiriX -= 0.4 * e; p.sikuKananX -= 0.4 * e;
        p.kepalaZ += 0.08 * e;
        break;
      case 'tepuk-bahu':
        p.bahuKananX -= 1.25 * e; p.sikuKananX -= 0.35 * e;
        p.pergelanganKananX += Math.sin(t * 7) * 0.28 * e;     // menepuk-nepuk
        p.badanX += 0.12 * e; p.kepalaZ += 0.1 * e;
        break;
      case 'serahkan':
        p.bahuKiriX -= 1.15 * e; p.bahuKananX -= 1.15 * e;
        p.sikuKiriX -= 0.25 * e; p.sikuKananX -= 0.25 * e;
        p.bahuKiriZ -= 0.12 * e; p.bahuKananZ -= 0.12 * e;
        p.badanX += 0.16 * e; p.kepalaX += 0.12 * e;
        break;
      case 'garuk-kepala': // eksplisit saja
        p.bahuKananX -= 1.35 * e; p.sikuKananX -= 1.85 * e;
        p.pergelanganKananX += Math.sin(t * 4) * 0.16 * e;
        p.kepalaZ += 0.1 * e;
        break;
      case 'menengadah': // kepala saja, tangan tetap di bawah
        p.kepalaX -= 0.3 * e; p.badanX -= 0.05 * e;
        break;
      case 'tunduk':
        p.kepalaX += 0.26 * e; p.badanX += 0.1 * e;
        p.bahuKiriZ -= 0.04 * e; p.bahuKananZ -= 0.04 * e;
        break;
      case 'tangan-di-pipi':
        // Kepala miring menunduk saja; tangan tetap rendah di pangkuan,
        // tidak naik menempel pipi (terlihat lebay di momen sedih).
        p.bahuKananX -= 0.25 * e; p.sikuKananX -= 0.5 * e;
        p.kepalaZ += 0.12 * e; p.kepalaX += 0.12 * e;
        break;
      case 'angguk':
        p.kepalaX += Math.sin(Math.min(1, e) * Math.PI * 1.6) * 0.16;
        break;
      case 'angguk-lemah':
        p.kepalaX += (0.13 + Math.sin(t * 1.6) * 0.06) * e;
        p.badanX += 0.06 * e;
        break;
      case 'geleng':
        p.kepalaY += Math.sin(t * 3.6) * 0.24 * e;
        break;
      case 'geleng-pelan':
        p.kepalaY += Math.sin(t * 1.9) * 0.2 * e;
        p.kepalaX += 0.1 * e;
        break;
      case 'acung-jempol':
        p.bahuKananX -= 0.85 * e; p.sikuKananX -= 1.5 * e;
        p.kepalaZ += 0.1 * e;
        break;
      case 'tepuk-tangan': // rendah setinggi perut, pelan
        p.bahuKiriX -= 0.65 * e; p.bahuKananX -= 0.65 * e;
        p.sikuKiriX -= 0.65 * e; p.sikuKananX -= 0.65 * e;
        p.bahuKiriZ += (-0.24 + Math.abs(Math.sin(t * 4.2)) * 0.22) * e;
        p.bahuKananZ += (-0.24 + Math.abs(Math.sin(t * 4.2)) * 0.22) * e;
        break;
      // --- ditahan ---
      case 'tangan-belakang':
        p.bahuKiriX += 0.42 * e; p.bahuKananX += 0.42 * e;
        p.sikuKiriX -= 0.55 * e; p.sikuKananX -= 0.55 * e;
        p.bahuKiriZ -= 0.18 * e; p.bahuKananZ -= 0.18 * e;
        p.badanX += 0.05 * e;
        break;
      case 'tangan-saku':
        p.bahuKiriX -= 0.18 * e; p.bahuKananX -= 0.18 * e;
        p.sikuKiriX -= 0.85 * e; p.sikuKananX -= 0.85 * e;
        p.bahuKiriZ += 0.3 * e; p.bahuKananZ += 0.3 * e;
        p.badanZ += Math.sin(t * 0.9) * 0.02 * e;
        break;
      case 'pegang-cangkir':
        // Cangkir rendah di pangkuan, bukan terangkat setinggi dada —
        // di momen sedih/terharu tangan terangkat terlihat aneh.
        p.bahuKananX -= 0.34 * e; p.sikuKananX -= 0.85 * e;
        p.bahuKiriX -= 0.24 * e; p.sikuKiriX -= 0.65 * e;
        p.bahuKiriZ -= 0.16 * e; p.bahuKananZ -= 0.16 * e;
        p.kepalaX += (0.13 + Math.max(0, Math.sin(t * 0.55)) * 0.08) * e;
        break;
      case 'berdoa':
        p.bahuKiriX -= 0.75 * e; p.bahuKananX -= 0.75 * e;
        p.sikuKiriX -= 1.9 * e; p.sikuKananX -= 1.9 * e;
        p.bahuKiriZ -= 0.38 * e; p.bahuKananZ -= 0.38 * e;     // telapak bertemu di dada
        p.kepalaX += 0.34 * e; p.badanX += 0.1 * e;
        break;
      case 'silang-tangan':
        p.bahuKiriX -= 0.4 * e; p.bahuKananX -= 0.4 * e;
        p.sikuKiriX -= 2.0 * e; p.sikuKananX -= 2.0 * e;
        p.bahuKiriZ -= 0.3 * e; p.bahuKananZ -= 0.3 * e;
        break;
      case 'tangan-di-lutut':
        p.bahuKiriX -= 0.8 * e; p.bahuKananX -= 0.8 * e;
        p.sikuKiriX -= 0.22 * e; p.sikuKananX -= 0.22 * e;
        break;
      case 'pegang-kentongan':
        p.bahuKananX -= 0.9 * e; p.sikuKananX -= 0.7 * e;
        p.pergelanganKananX += Math.sin(t * 4.4) * 0.22 * e;
        break;
      // --- keseharian ---
      case 'makan':
        p.bahuKiriX -= 0.65 * e; p.sikuKiriX -= 1.35 * e; p.bahuKiriZ -= 0.2 * e;
        p.bahuKananX -= (0.7 + Math.max(0, Math.sin(t * 2.6)) * 0.45) * e;
        p.sikuKananX -= (1.5 + Math.max(0, Math.sin(t * 2.6)) * 0.85) * e;
        p.kepalaX += (0.18 + Math.max(0, Math.sin(t * 2.6 + 0.6)) * 0.16) * e;
        break;
      case 'minum':
        p.bahuKananX -= (0.75 + Math.max(0, Math.sin(t * 1.5)) * 0.5) * e;
        p.sikuKananX -= (1.6 + Math.max(0, Math.sin(t * 1.5)) * 0.7) * e;
        p.kepalaX += (0.1 - Math.max(0, Math.sin(t * 1.5)) * 0.34) * e;
        break;
      case 'menyapu': case 'mengepel': {
        const ayunSapu = Math.sin(t * 2.8);
        p.badanX += 0.42 * e; p.badanY += ayunSapu * 0.3 * e;
        p.bahuKananX -= (0.95 + ayunSapu * 0.35) * e; p.sikuKananX -= 0.5 * e;
        p.bahuKiriX -= (0.7 - ayunSapu * 0.3) * e; p.sikuKiriX -= 0.85 * e;
        p.bahuKiriZ -= 0.2 * e; p.bahuKananZ -= 0.2 * e;
        p.kepalaX += 0.3 * e; p.akarX += ayunSapu * 0.05 * e;
        break;
      }
      case 'mencuci':
        p.badanX += 0.55 * e; p.kepalaX += 0.25 * e;
        p.bahuKiriX -= (0.85 + Math.sin(t * 4.6) * 0.3) * e;
        p.bahuKananX -= (0.85 - Math.sin(t * 4.6) * 0.3) * e;
        p.sikuKiriX -= 0.7 * e; p.sikuKananX -= 0.7 * e;
        p.lututKiriX += 0.25 * e; p.lututKananX += 0.25 * e; p.akarY -= 0.14 * e;
        break;
      case 'memasak':
        p.bahuKananX -= 0.85 * e; p.sikuKananX -= 0.75 * e;
        p.pergelanganKananX += Math.sin(t * 5.4) * 0.4 * e;
        p.badanY += Math.sin(t * 5.4) * 0.07 * e;
        p.bahuKiriX -= 0.6 * e; p.sikuKiriX -= 1.0 * e;
        p.kepalaX += 0.28 * e;
        break;
      case 'mengangkat-barang':
        p.badanX += (0.55 - e * 0.4) * e; p.akarY -= Math.sin(Math.min(1, e) * Math.PI) * 0.3;
        p.bahuKiriX -= 1.0 * e; p.bahuKananX -= 1.0 * e;
        p.sikuKiriX -= 0.65 * e; p.sikuKananX -= 0.65 * e;
        p.bahuKiriZ -= 0.22 * e; p.bahuKananZ -= 0.22 * e;
        p.lututKiriX += 0.5 * e; p.lututKananX += 0.5 * e;
        p.kepalaX -= 0.12 * e;
        break;
      case 'berhitung-uang':
        p.bahuKiriX -= 0.7 * e; p.sikuKiriX -= 1.45 * e; p.bahuKiriZ -= 0.28 * e;
        p.bahuKananX -= 0.7 * e; p.sikuKananX -= 1.5 * e; p.bahuKananZ -= 0.28 * e;
        p.pergelanganKananX += Math.sin(t * 6.2) * 0.32 * e;
        p.kepalaX += 0.34 * e; p.badanX += 0.12 * e;
        break;
      case 'menimbang':
        p.bahuKananX -= 1.05 * e; p.sikuKananX -= 0.45 * e;
        p.bahuKananZ += Math.sin(t * 1.9) * 0.07 * e;
        p.kepalaX += 0.3 * e; p.kepalaY += Math.sin(t * 1.3) * 0.12 * e;
        p.bahuKiriX -= 0.3 * e; p.sikuKiriX -= 0.8 * e;
        break;
      case 'memotong':
        p.bahuKananX -= 0.8 * e; p.sikuKananX -= 0.8 * e;
        p.pergelanganKananX += Math.abs(Math.sin(t * 6.8)) * 0.42 * e;
        p.bahuKiriX -= 0.72 * e; p.sikuKiriX -= 0.95 * e;
        p.kepalaX += 0.34 * e; p.badanX += 0.16 * e;
        break;
      case 'menjahit':
        p.bahuKiriX -= 0.68 * e; p.sikuKiriX -= 1.5 * e; p.bahuKiriZ -= 0.3 * e;
        p.bahuKananX -= (0.68 + Math.max(0, Math.sin(t * 3.4)) * 0.4) * e;
        p.sikuKananX -= (1.45 - Math.max(0, Math.sin(t * 3.4)) * 0.55) * e;
        p.kepalaX += 0.4 * e; p.badanX += 0.18 * e;
        break;
      case 'menyiram-tanaman':
        p.bahuKananX -= 0.95 * e; p.sikuKananX -= 0.4 * e;
        p.bahuKananZ += (0.25 + Math.sin(t * 1.6) * 0.3) * e;
        p.badanY += Math.sin(t * 1.6) * 0.16 * e;
        p.kepalaX += 0.26 * e; p.badanX += 0.14 * e;
        break;
      case 'memberi-makan':
        p.badanX += 0.62 * e; p.akarY -= 0.22 * e;
        p.lututKiriX += 0.55 * e; p.lututKananX += 0.55 * e;
        p.bahuKananX -= (0.9 + Math.sin(t * 3.2) * 0.18) * e; p.sikuKananX -= 0.35 * e;
        p.kepalaX += 0.2 * e;
        break;
      case 'menulis':
        p.bahuKananX -= 0.72 * e; p.sikuKananX -= 1.15 * e;
        p.pergelanganKananX += Math.sin(t * 7.4) * 0.16 * e;
        p.bahuKananZ -= 0.15 * e;
        p.bahuKiriX -= 0.6 * e; p.sikuKiriX -= 1.05 * e;
        p.kepalaX += 0.38 * e; p.badanX += 0.2 * e; p.badanY += 0.08 * e;
        break;
      case 'mengetik-hp':
        p.bahuKiriX -= 0.72 * e; p.bahuKananX -= 0.72 * e;
        p.sikuKiriX -= 1.55 * e; p.sikuKananX -= 1.55 * e;
        p.bahuKiriZ -= 0.3 * e; p.bahuKananZ -= 0.3 * e;
        p.pergelanganKiriX += Math.sin(t * 9.2) * 0.14 * e;
        p.pergelanganKananX += Math.sin(t * 9.2 + 2.1) * 0.14 * e;
        p.kepalaX += 0.42 * e; p.badanX += 0.12 * e;
        break;
      case 'pegang-hp':
        p.bahuKananX -= 0.7 * e; p.sikuKananX -= 1.5 * e; p.bahuKananZ -= 0.2 * e;
        p.kepalaX += 0.36 * e;
        break;
      case 'menelepon':
        p.bahuKananX -= 0.55 * e; p.sikuKananX -= 2.45 * e; p.bahuKananZ += 0.42 * e;
        p.kepalaZ += 0.16 * e; p.kepalaX += Math.sin(t * 2.2) * 0.07 * e;
        p.badanZ += Math.sin(t * 0.8) * 0.025 * e;
        break;
      case 'membaca': case 'pegang-buku':
        p.bahuKiriX -= 0.78 * e; p.bahuKananX -= 0.78 * e;
        p.sikuKiriX -= 1.25 * e; p.sikuKananX -= 1.25 * e;
        p.bahuKiriZ -= 0.26 * e; p.bahuKananZ -= 0.26 * e;
        p.kepalaX += 0.36 * e; p.kepalaY += Math.sin(t * 0.85) * 0.14 * e;
        break;
      case 'naik-motor':
        p.akarY -= 0.58 * e;
        p.kakiKiriX -= 1.35 * e; p.kakiKananX -= 1.35 * e;
        p.kakiKiriZ += 0.3 * e; p.kakiKananZ += 0.3 * e;
        p.lututKiriX += 1.45 * e; p.lututKananX += 1.45 * e;
        p.badanX += 0.24 * e; p.kepalaX -= 0.14 * e;
        p.bahuKiriX -= 0.92 * e; p.bahuKananX -= 0.92 * e;
        p.sikuKiriX -= 0.42 * e; p.sikuKananX -= 0.42 * e;
        p.bahuKiriZ += 0.28 * e; p.bahuKananZ += 0.28 * e;
        p.badanZ += Math.sin(t * 7.5) * 0.012 * e;             // getaran mesin
        break;
      case 'bersepeda': {
        const kayuh = t * 5.6;
        p.akarY -= 0.5 * e;
        p.kakiKiriX -= (0.95 + Math.sin(kayuh) * 0.55) * e;
        p.kakiKananX -= (0.95 + Math.sin(kayuh + Math.PI) * 0.55) * e;
        p.lututKiriX += (1.05 + Math.max(0, Math.sin(kayuh - 1.2)) * 0.85) * e;
        p.lututKananX += (1.05 + Math.max(0, Math.sin(kayuh + Math.PI - 1.2)) * 0.85) * e;
        p.badanX += 0.34 * e; p.kepalaX -= 0.2 * e;
        p.badanZ += Math.sin(kayuh) * 0.05 * e;
        p.bahuKiriX -= 0.85 * e; p.bahuKananX -= 0.85 * e;
        p.sikuKiriX -= 0.5 * e; p.sikuKananX -= 0.5 * e;
        p.bahuKiriZ += 0.24 * e; p.bahuKananZ += 0.24 * e;
        break;
      }
      case 'mendorong-gerobak':
        p.badanX += 0.48 * e; p.kepalaX -= 0.16 * e;
        p.bahuKiriX -= 1.05 * e; p.bahuKananX -= 1.05 * e;
        p.sikuKiriX -= 0.3 * e; p.sikuKananX -= 0.3 * e;
        p.bahuKiriZ += 0.2 * e; p.bahuKananZ += 0.2 * e;
        break;
      // --- sosial ---
      case 'jabat-tangan':
        p.bahuKananX -= 1.15 * e; p.sikuKananX -= 0.3 * e;
        p.pergelanganKananX += Math.sin(t * 6.4) * 0.2 * e;
        p.badanX += 0.14 * e; p.kepalaX += Math.sin(t * 3.2) * 0.09 * e;
        break;
      case 'tos':
        p.bahuKananX -= 1.85 * e; p.bahuKananZ += 0.12 * e;
        p.sikuKananX += 0.15 * e;
        p.akarY += Math.sin(Math.min(1, e) * Math.PI) * 0.16;
        p.kepalaX -= 0.14 * e;
        break;
      case 'peluk':
        p.bahuKiriX -= 1.35 * e; p.bahuKananX -= 1.35 * e;
        p.sikuKiriX -= 0.85 * e; p.sikuKananX -= 0.85 * e;
        p.bahuKiriZ -= 0.32 * e; p.bahuKananZ -= 0.32 * e;
        p.badanX += 0.2 * e; p.kepalaZ += 0.2 * e;
        p.badanZ += Math.sin(t * 2.0) * 0.03 * e;
        break;
      case 'cium-tangan':
        p.badanX += 0.58 * e; p.kepalaX += 0.42 * e;
        p.bahuKiriX -= 1.05 * e; p.bahuKananX -= 1.05 * e;
        p.sikuKiriX -= 1.5 * e; p.sikuKananX -= 1.5 * e;
        p.bahuKiriZ -= 0.3 * e; p.bahuKananZ -= 0.3 * e;
        break;
      case 'membungkuk-hormat':
        p.badanX += 0.68 * e; p.kepalaX += 0.3 * e;
        p.bahuKiriX += 0.3 * e; p.bahuKananX += 0.3 * e;
        p.sikuKiriX -= 0.4 * e; p.sikuKananX -= 0.4 * e;
        break;
      case 'lambai-dua-tangan':
        p.bahuKiriX -= 1.55 * e; p.bahuKananX -= 1.55 * e; p.sikuKiriX -= 0.5 * e; p.sikuKananX -= 0.5 * e;
        p.bahuKiriZ += 0.42 * e; p.bahuKananZ += 0.42 * e;
        p.sikuKiriX += (Math.sin(t * 10) * 0.5 - 0.2) * e;
        p.sikuKananX += (Math.sin(t * 10 + 1.6) * 0.5 - 0.2) * e;
        p.akarY += Math.abs(Math.sin(t * 5)) * 0.07 * e;
        p.kepalaZ += Math.sin(t * 5) * 0.08 * e;
        break;
      case 'jempol-dua':
        p.bahuKiriX -= 0.9 * e; p.bahuKananX -= 0.9 * e;
        p.sikuKiriX -= 1.55 * e; p.sikuKananX -= 1.55 * e;
        p.bahuKiriZ += 0.3 * e; p.bahuKananZ += 0.3 * e;
        p.kepalaZ += Math.sin(t * 3.4) * 0.09 * e;
        p.akarY += Math.abs(Math.sin(t * 3.4)) * 0.05 * e;
        break;
      case 'jari-hati':
        p.bahuKananX -= 1.25 * e; p.sikuKananX -= 1.9 * e; p.bahuKananZ -= 0.25 * e;
        p.kepalaZ += 0.24 * e;
        p.badanZ += Math.sin(t * 2.6) * 0.03 * e;
        break;
      case 'mengajak':
        p.bahuKananX -= 1.3 * e; p.sikuKananX -= 0.6 * e;
        p.pergelanganKananX += (Math.sin(t * 5.6) * 0.55 - 0.3) * e;
        p.badanX += 0.12 * e; p.kepalaZ += 0.12 * e;
        break;
      case 'menolak':
        p.bahuKananX -= 1.5 * e; p.sikuKananX += 0.25 * e;
        p.bahuKiriX -= 0.7 * e; p.sikuKiriX -= 0.6 * e;
        p.kepalaY += Math.sin(t * 6.2) * 0.3 * e;
        p.badanX -= 0.08 * e;
        break;
      case 'mengiyakan-semangat':
        p.kepalaX += (0.18 + Math.sin(t * 8.2) * 0.3) * e;
        p.bahuKananX -= 0.8 * e; p.sikuKananX -= 1.4 * e;
        p.akarY += Math.abs(Math.sin(t * 8.2)) * 0.06 * e;
        break;
      case 'geleng-keras':
        p.kepalaY += Math.sin(t * 11) * 0.5 * e;
        p.bahuKiriZ += 0.4 * e; p.bahuKananZ += 0.4 * e;
        p.sikuKiriX -= 0.7 * e; p.sikuKananX -= 0.7 * e;
        break;
      case 'tepuk-jidat': // eksplisit saja, sentuh pelan
        p.bahuKananX -= 1.55 * e; p.sikuKananX -= 1.75 * e;
        p.kepalaX += 0.18 * e; p.badanX += 0.09 * e;
        p.kepalaY += Math.sin(t * 1.8) * 0.08 * e;
        break;
      case 'tutup-mulut-kaget': // eksplisit saja, satu tangan, yang lain diam
        p.bahuKananX -= 0.8 * e; p.sikuKananX -= 2.0 * e;
        p.bahuKananZ -= 0.26 * e;
        p.kepalaX -= 0.09 * e; p.badanX -= 0.04 * e;
        break;
      case 'bisik-bisik':
        p.badanX += 0.3 * e; p.badanY += 0.34 * e;
        p.kepalaY += 0.5 * e; p.kepalaX += 0.12 * e;
        p.bahuKananX -= 0.68 * e; p.sikuKananX -= 2.05 * e; p.bahuKananZ -= 0.24 * e;
        break;
      // --- emosi / aksi ---
      case 'lompat-kegirangan': {
        const lompat = Math.abs(Math.sin(t * 5.2));
        p.akarY += lompat * 0.42 * e;
        p.squash += (0.5 - lompat) * 0.14 * e;
        p.bahuKiriX -= (1.05 + Math.sin(t * 10.4) * 0.35) * e;
        p.bahuKananX -= (1.05 - Math.sin(t * 10.4) * 0.35) * e;
        p.bahuKiriZ += 0.5 * e; p.bahuKananZ += 0.5 * e;
        p.kakiKiriX -= lompat * 0.5 * e; p.kakiKananX -= lompat * 0.3 * e;
        p.lututKiriX += lompat * 0.9 * e; p.lututKananX += lompat * 0.6 * e;
        p.kepalaZ += Math.sin(t * 5.2) * 0.12 * e;
        break;
      }
      case 'joget': {
        const ketuk = t * 6.4;
        p.akarY += Math.abs(Math.sin(ketuk)) * 0.13 * e;
        p.badanZ += Math.sin(ketuk) * 0.2 * e;
        p.badanY += Math.sin(ketuk * 0.5) * 0.34 * e;
        p.bahuKiriX -= (0.95 + Math.sin(ketuk) * 0.45) * e;
        p.bahuKananX -= (0.95 - Math.sin(ketuk) * 0.45) * e;
        p.bahuKiriZ += 0.55 * e; p.bahuKananZ += 0.55 * e;
        p.sikuKiriX -= (0.7 + Math.max(0, Math.sin(ketuk + 1.2)) * 0.8) * e;
        p.sikuKananX -= (0.7 + Math.max(0, Math.sin(ketuk + Math.PI + 1.2)) * 0.8) * e;
        p.kakiKiriX -= Math.max(0, Math.sin(ketuk)) * 0.55 * e;
        p.kakiKananX -= Math.max(0, Math.sin(ketuk + Math.PI)) * 0.55 * e;
        p.lututKiriX += Math.max(0, Math.sin(ketuk)) * 0.7 * e;
        p.lututKananX += Math.max(0, Math.sin(ketuk + Math.PI)) * 0.7 * e;
        p.kepalaZ += Math.sin(ketuk) * 0.16 * e;
        break;
      }
      case 'jatuh-tersandung':
        p.akarRotX += e * 1.25; p.akarY -= e * 0.85;
        p.bahuKiriX -= 1.35 * e; p.bahuKananX -= 1.45 * e;
        p.bahuKiriZ += 0.6 * e; p.bahuKananZ += 0.6 * e;
        p.kakiKiriX += 0.55 * e; p.kakiKananX -= 0.7 * e;
        p.lututKiriX += 0.7 * e; p.lututKananX += 0.4 * e;
        p.kepalaX -= 0.35 * e;
        break;
      case 'bangun':
        p.badanX += (1 - e) * 0.75; p.akarY -= (1 - e) * 0.55;
        p.lututKiriX += (1 - e) * 1.1; p.lututKananX += (1 - e) * 1.1;
        p.bahuKiriX -= (1 - e) * 0.9; p.bahuKananX -= (1 - e) * 0.9;
        p.kepalaX += (1 - e) * 0.3;
        break;
      case 'mendorong':
        p.badanX += 0.5 * e; p.akarX += Math.sin(t * 3.4) * 0.03 * e;
        p.bahuKiriX -= 1.35 * e; p.bahuKananX -= 1.35 * e;
        p.sikuKiriX -= 0.25 * e; p.sikuKananX -= 0.25 * e;
        p.kakiKiriX += 0.42 * e; p.kakiKananX -= 0.5 * e;
        p.lututKananX += 0.55 * e; p.kepalaX -= 0.18 * e;
        break;
      case 'menarik':
        p.badanX -= 0.38 * e;
        p.bahuKiriX -= (1.15 + Math.sin(t * 3.8) * 0.22) * e;
        p.bahuKananX -= (1.15 + Math.sin(t * 3.8) * 0.22) * e;
        p.sikuKiriX -= (0.75 - Math.sin(t * 3.8) * 0.3) * e;
        p.sikuKananX -= (0.75 - Math.sin(t * 3.8) * 0.3) * e;
        p.kakiKiriX -= 0.45 * e; p.kakiKananX += 0.4 * e;
        p.lututKiriX += 0.5 * e;
        break;
      case 'menendang-bola':
        p.kakiKananX += (0.65 - e * 1.85) * Math.min(1, e * 1.6);
        p.lututKananX += (1.15 - e * 1.0) * Math.min(1, e * 1.6);
        p.badanX -= 0.14 * e; p.badanY += 0.3 * e;
        p.bahuKiriX -= 0.9 * e; p.bahuKananX += 0.5 * e;
        p.bahuKiriZ += 0.45 * e; p.bahuKananZ += 0.45 * e;
        p.kakiKiriX -= 0.12 * e;
        break;
      case 'menangkap':
        p.bahuKiriX -= 1.45 * e; p.bahuKananX -= 1.45 * e;
        p.sikuKiriX -= 0.55 * e; p.sikuKananX -= 0.55 * e;
        p.bahuKiriZ -= 0.18 * e; p.bahuKananZ -= 0.18 * e;
        p.badanX += 0.16 * e; p.kepalaX -= 0.16 * e;
        p.lututKiriX += 0.35 * e; p.lututKananX += 0.35 * e; p.akarY -= 0.1 * e;
        break;
      case 'melempar':
        p.bahuKananX -= (1.95 - e * 1.25) * Math.min(1, e * 1.5);
        p.sikuKananX -= (1.15 - e * 1.0) * Math.min(1, e * 1.5);
        p.badanY += (0.4 - e * 0.75) * Math.min(1, e * 1.5);
        p.badanX += e * 0.3;
        p.kakiKiriX -= 0.4 * e; p.kakiKananX += 0.35 * e;
        p.bahuKiriX -= 0.6 * e;
        break;
      case 'memanjat': {
        const panjat = t * 3.6;
        p.bahuKiriX -= (1.85 + Math.sin(panjat) * 0.4) * e;
        p.bahuKananX -= (1.85 + Math.sin(panjat + Math.PI) * 0.4) * e;
        p.sikuKiriX -= (0.7 + Math.max(0, Math.sin(panjat - 1)) * 0.8) * e;
        p.sikuKananX -= (0.7 + Math.max(0, Math.sin(panjat + Math.PI - 1)) * 0.8) * e;
        p.kakiKiriX -= (0.85 + Math.sin(panjat + Math.PI) * 0.5) * e;
        p.kakiKananX -= (0.85 + Math.sin(panjat) * 0.5) * e;
        p.lututKiriX += (0.9 + Math.max(0, Math.sin(panjat)) * 0.7) * e;
        p.lututKananX += (0.9 + Math.max(0, Math.sin(panjat + Math.PI)) * 0.7) * e;
        p.badanX += 0.3 * e; p.kepalaX -= 0.42 * e;
        p.akarY += Math.abs(Math.sin(panjat)) * 0.09 * e;
        break;
      }
      case 'mengintip':
        p.badanY += 0.42 * e; p.badanZ += 0.22 * e; p.akarX += 0.16 * e;
        p.kepalaY += 0.55 * e; p.kepalaX += 0.08 * e;
        p.bahuKananX -= 0.9 * e; p.sikuKananX -= 1.7 * e;
        p.bahuKiriX -= 0.5 * e; p.sikuKiriX -= 1.1 * e;
        p.lututKiriX += 0.3 * e; p.lututKananX += 0.3 * e; p.akarY -= 0.1 * e;
        break;
      case 'bersembunyi':
        p.akarY -= 0.62 * e;
        p.kakiKiriX -= 1.9 * e; p.kakiKananX -= 1.9 * e;
        p.lututKiriX += 2.2 * e; p.lututKananX += 2.2 * e;
        p.badanX += 0.72 * e; p.kepalaX += 0.35 * e;
        p.bahuKiriX -= 1.5 * e; p.bahuKananX -= 1.5 * e;
        p.sikuKiriX -= 2.1 * e; p.sikuKananX -= 2.1 * e;
        p.badanZ += Math.sin(t * 6.8) * 0.02 * e;
        break;
      case 'mengendap':
        p.badanX += 0.52 * e; p.akarY -= 0.2 * e;
        p.lututKiriX += 0.62 * e; p.lututKananX += 0.62 * e;
        p.bahuKiriX -= 0.55 * e; p.bahuKananX -= 0.55 * e;
        p.sikuKiriX -= 0.9 * e; p.sikuKananX -= 0.9 * e;
        p.bahuKiriZ += 0.4 * e; p.bahuKananZ += 0.4 * e;
        p.kepalaY += Math.sin(t * 1.7) * 0.4 * e;
        break;
      case 'berlari-panik':
        p.bahuKiriX -= 0.85 * e; p.bahuKananX -= 0.85 * e; // panik: tangan rendah, bukan terangkat
        p.bahuKiriZ += 0.55 * e; p.bahuKananZ += 0.55 * e;
        p.sikuKiriX += Math.sin(t * 13) * 0.5 * e;
        p.sikuKananX += Math.sin(t * 13 + 1.6) * 0.5 * e;
        p.badanX += 0.22 * e; p.kepalaX -= 0.2 * e;
        break;
      case 'menunjuk-langit':
        p.bahuKananX -= 1.95 * e; p.sikuKananX += 0.12 * e;
        p.kepalaX -= 0.55 * e; p.badanX -= 0.12 * e;
        p.bahuKiriZ += 0.35 * e;
        break;
      case 'melihat-jam':
        p.bahuKiriX -= 0.95 * e; p.sikuKiriX -= 1.85 * e; p.bahuKiriZ -= 0.2 * e;
        p.kepalaX += 0.42 * e; p.kepalaY -= 0.3 * e;
        p.badanX += 0.1 * e;
        p.pergelanganKiriX += Math.sin(t * 2.4) * 0.12 * e;
        break;
      case 'menunggu-gelisah':
        p.badanZ += Math.sin(t * 2.2) * 0.05 * e;
        p.akarX += Math.sin(t * 2.2) * 0.045 * e;
        p.pergelanganKakiKananX += Math.abs(Math.sin(t * 8.6)) * 0.4 * e;
        p.bahuKiriX -= 0.5 * e; p.bahuKananX -= 0.5 * e;
        p.sikuKiriX -= 1.6 * e; p.sikuKananX -= 1.6 * e;
        p.kepalaY += Math.sin(t * 1.15) * 0.45 * e;
        break;
      case 'mondar-mandir':
        p.akarX += Math.sin(t * 1.45) * 0.55 * e;
        p.badanY += Math.sin(t * 1.45 + 1.1) * 0.5 * e;
        p.bahuKiriX -= 0.45 * e; p.bahuKananX -= 0.45 * e;
        p.sikuKiriX -= 1.7 * e; p.sikuKananX -= 1.7 * e;
        p.bahuKiriZ -= 0.28 * e; p.bahuKananZ -= 0.28 * e;
        p.kepalaX += 0.3 * e;
        p.kakiKiriX -= Math.max(0, Math.sin(t * 4.4)) * 0.4 * e;
        p.kakiKananX -= Math.max(0, Math.sin(t * 4.4 + Math.PI)) * 0.4 * e;
        break;
      // --- ibadah / adat ---
      case 'sujud':
        p.akarY -= 0.98 * e;
        p.kakiKiriX -= 0.15 * e; p.kakiKananX -= 0.15 * e;
        p.lututKiriX += 2.3 * e; p.lututKananX += 2.3 * e;
        p.badanX += 1.32 * e; p.kepalaX += 0.5 * e;
        p.bahuKiriX -= 1.55 * e; p.bahuKananX -= 1.55 * e;
        p.sikuKiriX -= 0.55 * e; p.sikuKananX -= 0.55 * e;
        p.bahuKiriZ += 0.3 * e; p.bahuKananZ += 0.3 * e;
        break;
      case 'rukuk':
        p.badanX += 1.42 * e; p.kepalaX -= 0.55 * e;
        p.bahuKiriX -= 0.55 * e; p.bahuKananX -= 0.55 * e;
        p.sikuKiriX -= 0.18 * e; p.sikuKananX -= 0.18 * e;
        p.bahuKiriZ -= 0.1 * e; p.bahuKananZ -= 0.1 * e;
        p.lututKiriX += 0.06 * e; p.lututKananX += 0.06 * e;
        break;
      case 'salam':
        p.kepalaY += Math.sin(t * 2.0) * 0.62 * e;
        p.kepalaX += 0.14 * e;
        p.bahuKiriX -= 0.62 * e; p.bahuKananX -= 0.62 * e;
        p.sikuKiriX -= 1.75 * e; p.sikuKananX -= 1.75 * e;
        p.bahuKiriZ -= 0.36 * e; p.bahuKananZ -= 0.36 * e;
        break;
      case 'sungkem':
        p.akarY -= 0.82 * e;
        p.kakiKiriX -= 0.12 * e; p.kakiKananX -= 0.12 * e;
        p.lututKiriX += 2.28 * e; p.lututKananX += 2.28 * e;
        p.badanX += 0.92 * e; p.kepalaX += 0.5 * e;
        p.bahuKiriX -= 1.15 * e; p.bahuKananX -= 1.15 * e;
        p.sikuKiriX -= 1.55 * e; p.sikuKananX -= 1.55 * e;
        p.bahuKiriZ -= 0.3 * e; p.bahuKananZ -= 0.3 * e;
        break;
      // --- ditahan tambahan ---
      case 'pegang-sapu':
        p.bahuKananX -= 0.85 * e; p.sikuKananX -= 0.55 * e;
        p.bahuKiriX -= 0.62 * e; p.sikuKiriX -= 0.95 * e;
        p.bahuKiriZ -= 0.18 * e; p.bahuKananZ -= 0.18 * e;
        break;
      case 'pegang-payung':
        p.bahuKananX -= 0.55 * e; p.sikuKananX -= 1.35 * e; p.bahuKananZ += 0.22 * e;
        p.kepalaX -= 0.1 * e;
        break;
      case 'pegang-tas':
        p.bahuKananX -= 0.16 * e; p.sikuKananX -= 0.32 * e; p.bahuKananZ += 0.3 * e;
        p.badanZ -= 0.045 * e;
        break;
      case 'pegang-senter':
        p.bahuKananX -= 1.15 * e; p.sikuKananX -= 0.45 * e;
        p.bahuKananZ += Math.sin(t * 1.25) * 0.24 * e;
        p.kepalaY += Math.sin(t * 1.25) * 0.3 * e;
        break;
      case 'pegang-bola':
        p.bahuKiriX -= 0.85 * e; p.bahuKananX -= 0.85 * e;
        p.sikuKiriX -= 0.95 * e; p.sikuKananX -= 0.95 * e;
        p.bahuKiriZ -= 0.3 * e; p.bahuKananZ -= 0.3 * e;
        p.badanX += 0.1 * e;
        break;
      // --- preset natural: akting kecil, timing tidak loop persis ---
      case 'menunggu': // berat badan pindah, sesekali lihat arah datangnya orang
        p.badanZ += Math.sin(t * 0.45) * 0.035 * e;
        p.akarX += Math.sin(t * 0.45) * 0.03 * e;
        p.kepalaY += (Math.max(0, Math.sin(t * 0.32)) ** 3) * 0.4 * e;
        p.pergelanganKakiKananX += Math.abs(Math.sin(t * 3.1)) * 0.1 * e;
        break;
      case 'mendengarkan': // diam, angguk sangat kecil tidak beraturan
        p.kepalaX += (Math.max(0, Math.sin(t * 0.9 + Math.sin(t * 0.23) * 2)) ** 4) * 0.09 * e;
        p.kepalaZ += Math.sin(t * 0.6) * 0.025 * e;
        p.badanX += 0.035 * e;
        break;
      case 'berpikir': // tatapan ke bawah-samping, badan diam
        p.kepalaX += 0.17 * e; p.kepalaY += 0.22 * e; p.kepalaZ += 0.06 * e;
        p.badanX += 0.05 * e;
        p.bahuKiriZ -= 0.03 * e; p.bahuKananZ -= 0.03 * e;
        break;
      case 'gugup': // jari/jempol gelisah kecil, berat badan tidak tenang
        p.badanZ += Math.sin(t * 1.15) * 0.03 * e;
        p.pergelanganKananX += Math.sin(t * 5.2) * 0.09 * e;
        p.kepalaY += Math.sin(t * 0.75) * 0.14 * e;
        p.bahuKiriZ += 0.06 * e; p.bahuKananZ += 0.06 * e;
        break;
      case 'melihat-sekitar': // kepala menoleh pelan bergantian arah
        p.kepalaY += Math.sin(t * 0.5) * 0.42 * e;
        p.kepalaX += Math.sin(t * 0.34 + 1) * 0.07 * e;
        p.badanY += Math.sin(t * 0.5 - 0.7) * 0.14 * e; // badan menyusul kepala
        break;
      case 'menoleh': // kepala dulu, badan menyusul sedikit
        p.kepalaY += 0.55 * e; p.badanY += 0.16 * e; p.kepalaX += 0.04 * e;
        break;
      case 'melihat-benda': // menunduk ke benda di tangan/lantai
        p.kepalaX += 0.34 * e; p.badanX += 0.1 * e;
        p.bahuKananX -= 0.32 * e; p.sikuKananX -= 0.55 * e;
        break;
      case 'ambil': case 'ambil-gelas': {
        // meraih setinggi meja, condong mengikuti tangan; tangan lain diam
        p.bahuKananX -= 0.95 * e; p.sikuKananX -= 0.38 * e;
        p.bahuKananZ -= 0.08 * e;
        p.pergelanganKananX += Math.sin(t * 1.6) * 0.04 * e;
        p.badanX += 0.15 * e; p.kepalaX += 0.18 * e; p.badanY -= 0.06 * e;
        break;
      }
      default: break;
    }
  }

  /*
   * hitung(keadaan, t, fase, amp)
   *   keadaan: {animasi, postur, gesture, gestureT, gestureDurasi, ekspresi}
   *   t: jam lokal karakter (detik), fase: fase langkah, amp: amplitudo jalan 0..1
   */
  function hitung(keadaan, t, fase, amp) {
    // director maksud (v2.0): {maksud:'ambil', intensity, ...} diterjemah
    // jadi keadaan biasa; field eksplisit keadaan tetap menang, JSON
    // lama tanpa maksud tidak berubah.
    if (keadaan && keadaan.maksud) {
      const terjemah = terjemahMaksud(Object.assign({}, keadaan.maksud,
        { id: keadaan.id || keadaan.karakterId }));
      keadaan = Object.assign({}, terjemah.keadaan, keadaan);
      delete keadaan.maksud;
    }
    const p = poseKosong();
    const animasi = keadaan.animasi || 'idle';
    const postur = keadaan.postur || 'berdiri';
    const ekspresi = normalisasiEkspresi(keadaan.ekspresi);
    const sedih = ['sedih', 'menangis', 'nangis-histeris', 'terharu', 'pasrah', 'lelah', 'mengantuk', 'mager', 'sakit', 'kesakitan', 'pingsan', 'mati'].includes(ekspresi)
      || postur === 'sedih' || postur === 'duduk-sedih';
    const bergerak = animasi === 'jalan' || animasi === 'lari';
    const lari = animasi === 'lari';
    const f = fase || 0;
    amp = amp == null ? (bergerak ? 1 : 0) : amp;

    // --- idle hidup: napas, berat badan bergeser, tangan tidak diam total ---
    const napas = Math.sin(t * (sedih ? 1.5 : 2.1));
    p.bahuKiriZ = 0.09; p.bahuKananZ = 0.09;
    p.sikuKiriX = -0.14; p.sikuKananX = -0.14;
    p.kakiKiriZ = 0.04; p.kakiKananZ = 0.04;
    if (!bergerak) {
      // Human Imperfection: tidak berdiri tegak sempurna — tiap karakter
      // punya kemiringan bawaan kecil yang tetap (dari fase), berat badan
      // pindah dengan ritme tidak teratur, bukan metronom.
      const miringBawaan = Math.sin(f * 7.3) * 0.016;
      const geser = Math.sin(t * 0.4 + f) * 0.7 + Math.sin(t * 0.173 + f * 2.1) * 0.45;
      p.akarX = geser * 0.016;
      p.badanZ = miringBawaan + geser * 0.016 + napas * 0.005;
      p.badanX = 0.015 + napas * 0.008;
      p.bahuKiriX = Math.sin(t * 1.4) * 0.02;                  // tangan menggantung di samping
      p.bahuKananX = -Math.sin(t * 1.4) * 0.02;
      p.sikuKiriX -= 0.03 + Math.sin(t * 0.9) * 0.02;
      p.sikuKananX -= 0.03 - Math.sin(t * 0.9) * 0.02;
      p.pergelanganKiriX = Math.sin(t * 1.1) * 0.03;
      p.pergelanganKananX = -Math.sin(t * 1.1) * 0.03;
      p.kepalaY = Math.sin(t * 0.3) * 0.08 + Math.sin(t * 0.17) * 0.05; // lirikan halus
      p.kepalaZ = Math.sin(f * 5.1) * 0.02 + Math.sin(t * 0.7) * 0.014; // kepala jarang lurus sempurna
      p.kepalaX = Math.sin(t * 0.55) * 0.018;
      p.lututKiriX = 0.03 + Math.max(0, geser) * 0.035;
      p.lututKananX = 0.03 + Math.max(0, -geser) * 0.035;
      if (sedih) {                                             // helaan napas sesekali
        const hela = Math.max(0, Math.sin(t * 0.42)) ** 3;
        p.badanX += 0.03 + hela * 0.03;
        p.kepalaX += 0.1;
        p.bahuKiriZ -= 0.03; p.bahuKananZ -= 0.03;
      }
    }

    // --- jalan / lari ---
    if (amp > 0.01) {
      const ayun = Math.sin(f), ayun2 = Math.sin(f + Math.PI);
      const gaya = keadaan.gayaJalan || 'dewasa'; const faktorGaya = gaya==='kakek'?0.72:gaya==='muda'?1.12:1; const ayunLengan = (lari ? 0.72 : 0.34) * faktorGaya * amp;
      const ayunKaki = (lari ? 0.85 : 0.5) * faktorGaya * amp;
      const sikuDasar = lari ? 0.8 : 0.16;
      const tekuk = fk => Math.max(0, Math.sin(fk - 2.2)) * (lari ? 1.25 : 0.55) * amp;
      p.akarY += Math.abs(Math.cos(f)) * 0.032 * amp;
      p.badanX += ((lari ? 0.2 : gaya==='kakek'?0.11:0.045) + Math.sin(f * 2) * 0.012) * amp;
      p.badanY += -ayun * 0.07 * amp;
      p.badanZ += -Math.sin(f) * 0.022 * amp;
      p.kepalaX += -(lari ? 0.2 : 0.045) * 0.55 * amp + Math.sin(f * 2 + 0.7) * 0.02 * amp;
      p.kepalaZ += Math.sin(f + 0.6) * 0.03 * amp;
      // langkah & ayunan tidak identik 100%: sisi dominan sedikit lebih besar
      const dominan = 1 + Math.sin(f * 3.7) * 0.05;
      p.bahuKiriX = ayun2 * ayunLengan * dominan;
      p.bahuKananX = ayun * ayunLengan / dominan;
      p.bahuKiriZ += Math.sin(f) * 0.04 * amp;
      p.bahuKananZ += Math.sin(f) * 0.04 * amp;
      p.sikuKiriX = -(sikuDasar * amp + 0.12 + Math.max(0, Math.sin(f + Math.PI - 0.8)) * 0.4 * amp);
      p.sikuKananX = -(sikuDasar * amp + 0.12 + Math.max(0, Math.sin(f - 0.8)) * 0.4 * amp);
      p.pergelanganKiriX = Math.sin(f - 1.4) * 0.25 * amp;
      p.pergelanganKananX = Math.sin(f + Math.PI - 1.4) * 0.25 * amp;
      p.kakiKiriX = ayun * ayunKaki * dominan;
      p.kakiKananX = ayun2 * ayunKaki / dominan;
      p.lututKiriX = tekuk(f); p.lututKananX = tekuk(f + Math.PI);
      p.pergelanganKakiKiriX = -(p.kakiKiriX + p.lututKiriX) * 0.55 * amp;
      p.pergelanganKakiKananX = -(p.kakiKananX + p.lututKananX) * 0.55 * amp;
      if (sedih && gaya==='kakek') { p.kepalaX += 0.12 * amp; p.badanX += 0.05 * amp; }
    }

    // --- ngobrol: manusia normal bicara tangannya kebanyakan diam.
    // Sesekali (gerbang lambat ~11 detik) satu tangan bergerak kecil
    // setinggi perut; tangan lain tetap di samping/pangkuan. ---
    if (animasi === 'ngobrol' && !bergerak) {
      const gerbang = Math.max(0, Math.sin(t * 0.85 + 1.3)) ** 4;
      const g = Math.sin(t * 2.2);
      p.bahuKananX -= gerbang * (0.2 + g * 0.07);
      p.sikuKananX -= gerbang * (0.38 + Math.sin(t * 1.9 + 0.8) * 0.1);
      p.kepalaX += Math.max(0, Math.sin(t * 1.5)) * 0.045;     // angguk sangat kecil
      p.kepalaZ += Math.sin(t * 0.9) * 0.025;
      p.badanX += 0.03;
      p.badanY += Math.sin(t * 0.8) * 0.025;
    }

    // --- look-at: kepala mengikuti objek/orang, badan menyusul sedikit.
    // Mata bergerak lebih dulu (lirikan diisi app seketika), kepala
    // mengejar lewat blend pose + pegas leher — tidak serempak mekanis.
    if (keadaan.lihatYaw != null && !bergerak) {
      const yaw = Math.max(-1.15, Math.min(1.15, keadaan.lihatYaw));
      p.kepalaY += yaw * 0.68;
      p.badanY += yaw * 0.2;
      p.kepalaX += Math.max(-0.5, Math.min(0.6, keadaan.lihatPitch || 0)) * 0.62;
    }

    // --- postur menimpa idle (tapi tidak saat berjalan) ---
    if (!bergerak && postur !== 'berdiri') terapkanPostur(p, postur, t, sedih);
    else if (!bergerak && sedih && postur === 'berdiri') terapkanPostur(p, 'sedih', t, true);

    // --- ekspresi memengaruhi kepala/bahu (bergradasi intensitas 0..1) ---
    const ei = keadaan.ekspresiIntensitas == null ? 1
      : Math.max(0, Math.min(1, keadaan.ekspresiIntensitas));
    const SENANG = ['senang', 'tersenyum', 'menyeringai', 'senyum', 'senyum-lebar', 'tertawa', 'kekeh', 'terima-kasih', 'senyum-malu', 'mengangguk', 'bangga', 'lega', 'berharap'];
    const SEDIH_E = ['sedih', 'menangis', 'nangis-histeris', 'terharu', 'pasrah', 'datar', 'sungkan', 'canggung'];
    if (['kaget', 'takut', 'panik', 'cemas', 'heran', 'terkejut-ringan', 'terkejut-berat', 'deg-degan', 'takut-banget', 'takut-parah', 'shock', 'teriak'].includes(ekspresi)) {
      // kaget = kepala mundur sedikit + mata lebar (wajah), tangan tetap di bawah
      p.kepalaX -= 0.09 * ei; p.bahuKiriZ += 0.09 * ei; p.bahuKananZ += 0.09 * ei;
      p.sikuKiriX -= 0.14 * ei; p.sikuKananX -= 0.14 * ei; p.badanX -= 0.03 * ei;
      if (['takut', 'panik', 'cemas', 'deg-degan', 'takut-banget', 'takut-parah'].includes(ekspresi)) {
        p.badanZ += Math.sin(t * 9) * 0.012 * ei;             // gemetar halus
        p.badanX += 0.05 * ei; p.akarY -= 0.03 * ei;
      }
    } else if (SENANG.includes(ekspresi)) {
      p.kepalaX -= 0.035 * ei; p.kepalaZ += Math.sin(t * 1.1) * 0.02 * ei;
      p.badanX -= 0.02 * ei;
      if (ekspresi === 'tertawa' || ekspresi === 'kekeh') {
        // tertawa = bahu berguncang kecil, kepala menengadah sedikit, tanpa tepuk tangan
        p.badanX += (0.045 + Math.sin(t * 6.5) * 0.032) * ei;
        p.kepalaX += (-0.05 + Math.sin(t * 6.5 + 0.8) * 0.04) * ei;
        p.bahuKiriZ += 0.07 * ei; p.bahuKananZ += 0.07 * ei;
      } else if (ekspresi === 'bangga' || ekspresi === 'lega') {
        p.badanX -= 0.05 * ei; p.kepalaX -= 0.06 * ei;
        p.bahuKiriZ += 0.08 * ei; p.bahuKananZ += 0.08 * ei;
        if (ekspresi === 'lega') p.badanX += Math.max(0, Math.sin(t * 0.7)) ** 2 * 0.04 * ei;
      } else if (ekspresi === 'berharap') {
        p.kepalaX -= 0.1 * ei;                                 // menatap ke atas, tangan diam
      }
    } else if (SEDIH_E.includes(ekspresi)) {
      // sedih = bahu turun sedikit, kepala menunduk sedikit, diam
      p.kepalaX += 0.09 * ei; p.badanX += 0.045 * ei;
      p.bahuKiriZ -= 0.025 * ei; p.bahuKananZ -= 0.025 * ei;
      if (ekspresi === 'menangis' || ekspresi === 'nangis-histeris') {
        p.badanZ += Math.sin(t * 5) * 0.011 * ei;             // sesenggukan sangat halus
        p.kepalaX += Math.sin(t * 5) * 0.014 * ei;
      } else if (ekspresi === 'terharu') {
        p.kepalaZ += 0.055 * ei;                               // tanpa tangan ke dada
      } else if (ekspresi === 'pasrah') {
        p.bahuKiriZ += 0.18 * ei; p.bahuKananZ += 0.18 * ei;
        p.sikuKiriX -= 0.22 * ei; p.sikuKananX -= 0.22 * ei;
        p.kepalaY += Math.sin(t * 1.8) * 0.14 * ei;
      }
    } else if (['marah', 'kesal', 'jengkel', 'cemburu', 'sinis', 'skeptis', 'dingin', 'senyum-sombong'].includes(ekspresi)) {
      p.badanX += 0.07 * ei; p.kepalaX += 0.055 * ei;
      p.bahuKiriZ += 0.13 * ei; p.bahuKananZ += 0.13 * ei;
      p.sikuKiriX -= 0.32 * ei; p.sikuKananX -= 0.32 * ei;     // lengan menegang sedikit
      if (ekspresi === 'marah' || ekspresi === 'jengkel') {
        p.badanZ += Math.sin(t * 8) * 0.01 * ei;
        p.kepalaY += Math.sin(t * 1.9) * 0.07 * ei;
      } else if (ekspresi === 'kesal' || ekspresi === 'sinis' || ekspresi === 'skeptis') {
        p.pergelanganKakiKananX += Math.abs(Math.sin(t * 5)) * 0.16 * ei;
        p.badanY += 0.13 * ei;
      } else {
        p.badanY += 0.17 * ei; p.kepalaY -= 0.1 * ei;          // dingin/sombong: badan memutar, tangan diam
      }
    } else if (ekspresi === 'bingung' || ekspresi === 'pusing') {
      p.kepalaZ += 0.13 * ei; p.kepalaY += Math.sin(t * 1.3) * 0.11 * ei;
      // bingung tanpa garuk kepala otomatis
    } else if (['malu', 'malu-banget', 'senyum-malu', 'canggung', 'sungkan'].includes(ekspresi)) {
      p.kepalaX += 0.19 * ei; p.kepalaZ += 0.08 * ei;
      p.badanZ += Math.sin(t * 1.7) * 0.018 * ei;              // malu: menunduk, tangan diam
    } else if (['lelah', 'mengantuk', 'mager', 'sakit', 'kesakitan', 'meringis', 'muntah', 'pingsan', 'mati', 'mata-tertutup'].includes(ekspresi)) {
      p.badanX += 0.09 * ei; p.kepalaX += 0.12 * ei;
      p.bahuKiriZ -= 0.03 * ei; p.bahuKananZ -= 0.03 * ei;
      if (ekspresi === 'mengantuk') {
        const anggukNgantuk = Math.max(0, Math.sin(t * 0.85)) ** 3;
        p.kepalaX += anggukNgantuk * 0.26 * ei;                // kepala jatuh mengantuk
        p.badanX += anggukNgantuk * 0.12 * ei;
      } else if (['sakit', 'kesakitan', 'meringis', 'muntah'].includes(ekspresi)) {
        p.badanX += 0.06 * ei;                                 // sakit: membungkuk sedikit, tangan diam
        p.badanZ += Math.sin(t * 1.2) * 0.02 * ei;
      }
    } else if (ekspresi === 'jijik') {
      p.kepalaX -= 0.11 * ei; p.kepalaY += 0.2 * ei; p.badanX -= 0.06 * ei;
      // jijik tanpa tutup hidung otomatis
    } else if (ekspresi === 'curiga') {
      p.kepalaY += 0.18 * ei; p.kepalaX += 0.06 * ei; p.badanY += 0.12 * ei;
      // curiga tanpa silang tangan otomatis
    } else if (ekspresi === 'sombong') {
      p.kepalaX -= 0.14 * ei; p.badanX -= 0.07 * ei;
      p.badanZ += Math.sin(t * 1.0) * 0.018 * ei;
    }

    // bahasa tubuh ekspresi lembar referensi yang belum tercakup di atas
    if (ekspresi === 'pusing') {
      p.kepalaZ += Math.sin(t * 1.6) * 0.14 * ei;
      p.badanZ += Math.sin(t * 1.6 + 0.7) * 0.05 * ei;
      p.akarX += Math.sin(t * 1.7) * 0.045 * ei;
    } else if (ekspresi === 'mager' || ekspresi === 'datar') {
      p.badanX += 0.11 * ei; p.kepalaX += 0.1 * ei;
      p.bahuKiriZ -= 0.04 * ei; p.bahuKananZ -= 0.04 * ei;
    } else if (ekspresi === 'teriak') {
      p.kepalaX -= 0.13 * ei; p.badanX -= 0.04 * ei;
      p.bahuKiriZ += 0.22 * ei; p.bahuKananZ += 0.22 * ei;
    } else if (ekspresi === 'muntah') {
      p.badanX += (0.3 + Math.max(0, Math.sin(t * 2.4)) * 0.1) * ei;
      p.kepalaX += 0.26 * ei;
    } else if (ekspresi === 'shock') {
      p.badanX -= 0.04 * ei; p.kepalaX -= 0.12 * ei;
      p.bahuKiriZ += 0.12 * ei; p.bahuKananZ += 0.12 * ei;
    } else if (ekspresi === 'pingsan' || ekspresi === 'mati') {
      p.badanX += 0.2 * ei; p.kepalaX += 0.32 * ei; p.kepalaZ += 0.12 * ei;
      p.akarY -= 0.06 * ei;
      p.bahuKiriZ += 0.12 * ei; p.bahuKananZ += 0.12 * ei;
    } else if (ekspresi === 'dingin') {
      p.badanY += 0.2 * ei; p.kepalaY -= 0.14 * ei; p.kepalaX -= 0.07 * ei;
    } else if (ekspresi === 'menggeleng') {
      p.kepalaY += Math.sin(t * 2.8) * 0.18 * ei;
    } else if (ekspresi === 'mengangguk' || ekspresi === 'terima-kasih') {
      p.kepalaX += (0.07 + Math.max(0, Math.sin(t * 2.2)) * 0.09) * ei;
      p.badanX += 0.045 * ei;
    } else if (ekspresi === 'menunjuk') {
      p.bahuKananX -= 1.15 * ei; p.sikuKananX -= 0.12 * ei;
      p.badanY += 0.18 * ei;
    }

    // --- gesture ---
    const nama = keadaan.gesture;
    if (nama) {
      if (nama === 'lompat') {
        const dur = keadaan.gestureDurasi || GESTURE.lompat;
        const pr = jepit((keadaan.gestureT || 0) / dur, 0, 1);
        if (pr < 0.22) p.squash = Math.sin(pr / 0.22 * Math.PI) * 0.15;
        else if (pr < 0.78) {
          const q = (pr - 0.22) / 0.56;
          p.akarY += Math.sin(q * Math.PI) * 0.85;
          p.squash = -Math.sin(q * Math.PI) * 0.09;
          const e = Math.sin(q * Math.PI);
          p.bahuKiriX -= 1.5 * e; p.bahuKananX -= 1.5 * e;
          p.kakiKiriX -= 0.35 * e; p.kakiKananX -= 0.15 * e;
          p.lututKiriX += 0.8 * e; p.lututKananX += 0.55 * e;
        } else p.squash = Math.sin((pr - 0.78) / 0.22 * Math.PI) * 0.17;
      } else if (TAHAN.includes(nama)) {
        terapkanGesture(p, nama, 1, t);
      } else if (GESTURE[nama]) {
        const dur = keadaan.gestureDurasi || GESTURE[nama];
        let pr = jepit((keadaan.gestureT || 0) / dur, 0, 1);
        const KUNCI_FASE = ['menunjuk', 'serahkan', 'ambil', 'ambil-gelas',
          'lambai', 'jabat-tangan', 'menangkap', 'melempar'];
        if (KUNCI_FASE.includes(nama)) {
          // fase berurutan + jeda antar lapisan: mata/kepala memimpin,
          // badan penyeimbang kecil, tangan paling akhir (follow-through).
          // Progres di-warp deterministik per id: timing asimetris &
          // tidak serempak antar karakter, render tetap konsisten.
          const idG = keadaan.id || keadaan.karakterId || 'karakter';
          const warp = 2 - variasiKarakter(idG, nama).faktorDurasi;
          pr = jepit(pr * warp, 0, 1);
          const fg = faseGesture(nama, pr, { id: idG });
          const sebelum = Object.assign({}, p);
          terapkanGesture(p, nama, fg.bobotLengan, t);
          const skala = (bobot) => fg.bobotLengan > 0.02
            ? jepit(bobot / fg.bobotLengan, 0, 1.6) : 1;
          for (const k of ['kepalaX', 'kepalaY', 'kepalaZ'])
            p[k] = sebelum[k] + (p[k] - sebelum[k]) * skala(fg.bobotKepala);
          for (const k of ['badanX', 'badanY', 'badanZ', 'akarX', 'akarY'])
            p[k] = sebelum[k] + (p[k] - sebelum[k]) *
              skala(fg.bobotBadan / 0.55) * 0.8;
          for (const k of ['pergelanganKiriX', 'pergelanganKananX',
              'sikuKiriX', 'sikuKananX'])
            p[k] = sebelum[k] + (p[k] - sebelum[k]) * skala(fg.bobotTangan);
          p.faseGesture = fg.fase;
        } else {
          terapkanGesture(p, nama, amplop(pr), t);
        }
      }
    }
    // --- lapisan v2.0: idle kontekstual & emosi eksplisit (field baru,
    // naskah lama tanpa field ini tidak berubah), micro acting per
    // preset kualitas, mata memimpin tatapan, kontak objek terjaga ---
    const idK = keadaan.id || keadaan.karakterId || 'karakter';
    const kualitas = presetKualitas(keadaan.kualitas);
    if (!bergerak && keadaan.idleKonteks) {
      const idleL = idleKontekstual(keadaan.idleKonteks, t, { id: idK });
      for (const k of Object.keys(idleL)) if (p[k] != null) p[k] += idleL[k] * 0.7;
    }
    if (keadaan.emosi) {
      const emosiL = emosiBahasaTubuh(keadaan.emosi,
        keadaan.ekspresiIntensitas, t, { id: idK });
      for (const k of Object.keys(emosiL)) if (p[k] != null) p[k] += emosiL[k];
    }
    if (kualitas.microActing > 0) {
      const vK = variasiKarakter(idK, 'micro');
      p.kepalaZ += Math.sin(t * 1.7 + vK.fase * 2) * 0.006 * kualitas.microActing;
      p.pergelanganKananX += Math.sin(t * 2.3 + vK.fase) * 0.008 *
        kualitas.microActing;
      p.pergelanganKiriX -= Math.sin(t * 2.1 + vK.fase) * 0.007 *
        kualitas.microActing;
    }
    if (keadaan.lihatYaw != null) {
      const tatap = koordinasiTatap(keadaan.lihatYaw, keadaan.lihatPitch,
        keadaan.waktuSejakLihat);
      p.mataX = tatap.mataX; p.mataY = tatap.mataY;   // mata dulu, kepala menyusul
    }
    if (keadaan.bawaObjek || keadaan.pegangObjek) {
      // lengan pembawa terkunci pose pegang (kontak terjaga saat jalan
      // maupun gesture); gesture serahkan/ambil adalah pengecualian
      if (!['serahkan', 'ambil', 'ambil-gelas'].includes(keadaan.gesture)) {
        const sisi = keadaan.sisiBawa === 'kiri' ? 'Kiri' : 'Kanan';
        const kunciPose = { ['bahu' + sisi + 'X']: -0.52,
          ['siku' + sisi + 'X']: -0.92, ['bahu' + sisi + 'Z']: 0.14,
          ['pergelangan' + sisi + 'X']: -0.08 };
        for (const k of Object.keys(kunciPose))
          p[k] += (kunciPose[k] - p[k]) * 0.88;
        p.badanZ += sisi === 'Kanan' ? 0.04 : -0.04;  // penyeimbang beban
        p.badanX -= 0.03;
      }
    }
    p.squash += napas * 0.006;
    const ig = keadaan.intensitasGerak;
    if (ig != null && ig !== 1) {
      for (const k of KUNCI)
        if (!k.startsWith('akar')) p[k] *= ig;
    }
    return p;
  }


  // --- parameter wajah per ekspresi (digambar dinamis oleh karakter) ---
  // alisY: +naik, alisMiring: +ujung dalam turun (marah), -ujung dalam naik (sedih)
  // mataBuka 0..1.3, mataSenyum: mata melengkung bahagia, mataSempit: menyipit
  // mulutLengkung -1..1, mulutBuka 0..1, mulutLebar 0..1.3, gigi 0/1
  // rona/airMata/keringat/urat/kantung/hidung 0..1, lirikanX/Y -1..1
  const WAJAH_DASAR = { alisY: 0, alisMiring: 0, mataBuka: 1, mataSenyum: 0,
    mataSempit: 0, kilauMata: 0.75, lirikanX: 0, lirikanY: 0, mulutLengkung: 0.08,
    mulutBuka: 0, mulutLebar: 0.8, gigi: 0, bibirGetar: 0, hidung: 0,
    rona: 0, airMata: 0, keringat: 0, urat: 0, kantung: 0,
    mataSpiral: 0, mataX: 0, mataPutih: 0, mataBintang: 0,
    wajahPucat: 0, lidah: 0, muntah: 0, gemetar: 0, alisTebal: 0.65 };
  const WAJAH = {
    'netral': {},
    'senyum': { kilauMata: 0.95, alisY: .15, mataSenyum: .35, mulutLengkung: .55, mulutLebar: .95, rona: .35 },
    'senyum-lebar': { kilauMata: 1, alisY: .3, mataSenyum: .7, mataBuka: .85, mulutLengkung: .85, mulutBuka: .3, mulutLebar: 1.15, gigi: 1, rona: .55 },
    'tertawa': { kilauMata: 0.9, alisY: .35, mataSenyum: 1, mataBuka: .25, mulutLengkung: .9, mulutBuka: .95, mulutLebar: 1.2, gigi: 1, rona: .7 },
    'sedih': { alisMiring: -.8, alisY: .2, mataBuka: .72, lirikanY: .45, mulutLengkung: -.65, mulutLebar: .75, airMata: .45, kantung: .3 },
    'menangis': { kilauMata: 0.25, alisMiring: -1, alisY: .3, mataBuka: .35, mataSempit: .5, lirikanY: .5, mulutLengkung: -.85, mulutBuka: .45, mulutLebar: .9, bibirGetar: 1, airMata: 1, rona: .4 },
    'terharu': { kilauMata: 1, alisMiring: -.65, alisY: .35, mataBuka: .8, mataSenyum: .3, mulutLengkung: .4, mulutLebar: .85, airMata: .7, rona: .5 },
    'kaget': { kilauMata: 0.9, alisY: 1, mataBuka: 1.3, mulutLengkung: 0, mulutBuka: .8, mulutLebar: .45, keringat: .3 },
    'takut': { kilauMata: 0.65, alisY: .85, alisMiring: -.55, mataBuka: 1.25, lirikanX: .5, mulutLengkung: -.35, mulutBuka: .4, mulutLebar: .8, bibirGetar: .7, keringat: 1 },
    'marah': { kilauMata: 0.55, alisMiring: 1, alisY: -.35, mataBuka: .8, mataSempit: .55, mulutLengkung: -.55, mulutBuka: .35, mulutLebar: .95, gigi: 1, urat: 1, rona: .45, hidung: .5 },
    'kesal': { kilauMata: 0.5, alisMiring: .7, alisY: -.2, mataBuka: .75, mataSempit: .6, lirikanX: .65, mulutLengkung: -.45, mulutLebar: .7, urat: .45 },
    'bingung': { kilauMata: 0.7, alisY: .4, alisMiring: -.3, mataBuka: .9, lirikanX: .55, lirikanY: -.3, mulutLengkung: -.1, mulutBuka: .18, mulutLebar: .55 },
    'malu': { kilauMata: 0.8, alisMiring: -.45, alisY: .3, mataBuka: .65, lirikanY: .65, lirikanX: .35, mulutLengkung: .3, mulutLebar: .6, rona: 1 },
    'bangga': { kilauMata: 0.9, alisY: .25, mataBuka: .85, mataSenyum: .4, lirikanY: -.25, mulutLengkung: .65, mulutLebar: 1, gigi: 1, rona: .3 },
    'lelah': { kilauMata: 0.3, alisMiring: -.35, mataBuka: .45, kantung: 1, lirikanY: .35, mulutLengkung: -.25, mulutLebar: .7 },
    'mengantuk': { kilauMata: 0.2, alisY: -.15, mataBuka: .18, kantung: .7, lirikanY: .5, mulutLengkung: -.05, mulutBuka: .55, mulutLebar: .5 },
    'sakit': { kilauMata: 0.3, alisMiring: -.7, mataBuka: .5, mataSempit: .6, kantung: .8, mulutLengkung: -.6, mulutBuka: .25, gigi: 1, keringat: .8, rona: .25 },
    'jijik': { kilauMata: 0.45, alisMiring: .55, mataBuka: .6, mataSempit: .75, hidung: 1, lirikanX: .5, mulutLengkung: -.7, mulutBuka: .3, mulutLebar: .65 },
    'curiga': { kilauMata: 0.5, alisMiring: .45, alisY: -.1, mataBuka: .7, mataSempit: .8, lirikanX: .8, mulutLengkung: -.2, mulutLebar: .6 },
    'berharap': { kilauMata: 1, alisY: .55, alisMiring: -.4, mataBuka: 1.15, lirikanY: -.45, mulutLengkung: .45, mulutBuka: .22, mulutLebar: .8, rona: .4 },
    'lega': { kilauMata: 0.85, alisY: .2, mataSenyum: .65, mataBuka: .5, mulutLengkung: .6, mulutBuka: .35, mulutLebar: .95, rona: .35 },
    'cemburu': { kilauMata: 0.5, alisMiring: .8, mataBuka: .75, mataSempit: .7, lirikanX: -.75, mulutLengkung: -.5, mulutLebar: .65, rona: .5, urat: .4 },
    'sombong': { kilauMata: 0.6, alisY: .3, mataBuka: .65, mataSempit: .45, lirikanY: .55, mulutLengkung: .35, mulutLebar: .75 },
    'pasrah': { kilauMata: 0.35, alisMiring: -.5, alisY: .25, mataBuka: .55, lirikanY: .4, mulutLengkung: -.3, mulutLebar: .7, kantung: .4 },
  };

  // Ekspresi lembar referensi (gaya piksel kotak) + penyesuaian ekspresi lama.
  Object.assign(WAJAH, {
    'senang': { kilauMata: .9, alisY: .18, mataSenyum: .3, mulutLengkung: .72, mulutBuka: .34, mulutLebar: .95, rona: .25 },
    'tersenyum': { kilauMata: .9, alisY: .15, mataSenyum: .78, mataBuka: .42, mulutLengkung: .78, mulutLebar: 1.02, rona: .35 },
    'menyeringai': { kilauMata: .95, alisY: .28, mataSenyum: .9, mataBuka: .3, mulutLengkung: .92, mulutBuka: .42, mulutLebar: 1.28, gigi: 1, rona: .3 },
    'mata-tertutup': { kilauMata: .25, alisY: .08, mataBuka: .04, mataSenyum: .18, mulutLengkung: .22, mulutBuka: .38, mulutLebar: 1.05, gigi: 1 },
    'datar': { kilauMata: .35, alisY: -.08, mataBuka: .62, mataSempit: .28, lirikanY: .18, mulutLengkung: -.04, mulutLebar: .58 },
    'jengkel': { kilauMata: .45, alisMiring: .88, alisY: -.28, mataBuka: .68, mataSempit: .72, lirikanX: -.55, mulutLengkung: -.58, mulutLebar: .66, urat: .55 },
    'panik': { kilauMata: .75, alisY: .78, alisMiring: -.42, mataBuka: 1.18, mulutLengkung: -.42, mulutBuka: .58, mulutLebar: .72, bibirGetar: .85, keringat: .85, gemetar: .8 },
    'cemas': { kilauMata: .45, alisMiring: -.72, alisY: .48, mataBuka: .78, lirikanX: .48, lirikanY: .25, mulutLengkung: -.52, mulutLebar: .62, keringat: .75, bibirGetar: .35 },
    'sinis': { kilauMata: .45, alisMiring: .38, alisY: -.12, mataBuka: .58, mataSempit: .72, lirikanX: .72, mulutLengkung: .18, mulutLebar: .62, rona: .18 },
    'skeptis': { kilauMata: .45, alisMiring: .52, alisY: .08, mataBuka: .62, mataSempit: .68, lirikanX: -.62, mulutLengkung: -.28, mulutLebar: .6 },
    'mager': { kilauMata: .22, alisMiring: -.28, mataBuka: .38, mataSempit: .42, kantung: .75, lirikanY: .48, mulutLengkung: -.32, mulutLebar: .62 },
    'pusing': { kilauMata: .3, alisMiring: -.35, mataBuka: .9, mataSpiral: 1, mulutLengkung: -.38, mulutBuka: .22, mulutLebar: .62, keringat: .35, gemetar: .45 },
    'heran': { kilauMata: .85, alisY: .72, mataBuka: 1.08, mulutLengkung: 0, mulutBuka: .34, mulutLebar: .42 },
    'terkejut-ringan': { kilauMata: .85, alisY: .82, mataBuka: 1.12, mulutLengkung: -.08, mulutBuka: .48, mulutLebar: .5, keringat: .2 },
    'terkejut-berat': { kilauMata: .8, alisY: 1, alisMiring: -.25, mataBuka: 1.28, mulutLengkung: -.18, mulutBuka: .72, mulutLebar: .58, keringat: .55, gemetar: .35 },
    'malu-banget': { kilauMata: .65, alisMiring: -.62, alisY: .42, mataBuka: .48, lirikanY: .72, lirikanX: .42, mulutLengkung: -.22, mulutBuka: .24, mulutLebar: .58, rona: 1, keringat: .3 },
    'deg-degan': { kilauMata: .55, alisMiring: -.55, alisY: .52, mataBuka: .92, lirikanX: .38, mulutLengkung: -.3, mulutBuka: .36, mulutLebar: .52, keringat: .65, bibirGetar: .65, gemetar: .75 },
    'takut-banget': { kilauMata: .55, alisY: .95, alisMiring: -.65, mataBuka: 1.32, lirikanX: .55, mulutLengkung: -.55, mulutBuka: .82, mulutLebar: .88, gigi: 1, keringat: 1, bibirGetar: 1, gemetar: 1 },
    'senyum-malu': { kilauMata: .9, alisMiring: -.32, alisY: .28, mataSenyum: .82, mataBuka: .36, lirikanY: .35, mulutLengkung: .62, mulutLebar: .78, rona: .9 },
    'canggung': { kilauMata: .55, alisMiring: -.48, alisY: .38, mataBuka: .72, lirikanX: .68, lirikanY: .3, mulutLengkung: -.18, mulutBuka: .2, mulutLebar: .58, keringat: .8, rona: .35 },
    'terima-kasih': { kilauMata: .95, alisY: .25, mataSenyum: .95, mataBuka: .28, mulutLengkung: .82, mulutBuka: .3, mulutLebar: 1.05, gigi: 1, rona: .55, keringat: .18 },
    'menunjuk': { kilauMata: .9, alisY: .3, mataSenyum: .55, mataBuka: .55, mulutLengkung: .58, mulutBuka: .42, mulutLebar: .82, lidah: 1, rona: .3 },
    'mengangguk': { kilauMata: .8, alisY: .18, mataSenyum: .72, mataBuka: .42, mulutLengkung: .48, mulutLebar: .78, rona: .25 },
    'menggeleng': { kilauMata: .55, alisMiring: .25, mataBuka: .58, mataSempit: .45, lirikanX: -.45, mulutLengkung: -.35, mulutLebar: .62 },
    'kekeh': { kilauMata: .95, alisY: .32, mataSenyum: 1, mataBuka: .22, mulutLengkung: .88, mulutBuka: .58, mulutLebar: 1.12, gigi: 1, rona: .6 },
    'senyum-sombong': { kilauMata: .65, alisY: .38, mataBuka: .58, mataSempit: .5, lirikanY: .48, mulutLengkung: .58, mulutLebar: .82, rona: .2 },
    'sungkan': { kilauMata: .6, alisMiring: -.52, alisY: .34, mataBuka: .66, lirikanY: .58, lirikanX: .38, mulutLengkung: -.12, mulutLebar: .58, rona: .55 },
    'dingin': { kilauMata: .5, alisMiring: .42, alisY: -.05, mataBuka: .62, mataSempit: .58, lirikanX: -.72, mulutLengkung: -.18, mulutLebar: .58, mataBintang: .45 },
    'teriak': { kilauMata: .7, alisMiring: .55, alisY: .45, mataBuka: 1.05, mulutLengkung: -.25, mulutBuka: 1, mulutLebar: 1.05, gigi: 1, urat: .35, gemetar: .4 },
    'muntah': { kilauMata: .25, alisMiring: .72, mataBuka: .32, mataSempit: .85, mulutLengkung: -.55, mulutBuka: .62, mulutLebar: .82, muntah: 1, keringat: .65, wajahPucat: .35 },
    'kesakitan': { kilauMata: .3, alisMiring: -.78, mataBuka: .48, mataSempit: .68, mulutLengkung: -.72, mulutBuka: .42, mulutLebar: .92, gigi: 1, keringat: .55, rona: .35, gemetar: .45 },
    'meringis': { kilauMata: .35, alisMiring: .82, mataBuka: .28, mataSempit: .9, mulutLengkung: -.45, mulutBuka: .38, mulutLebar: 1.02, gigi: 1, gemetar: .55 },
    'nangis-histeris': { kilauMata: .2, alisMiring: -1, alisY: .42, mataBuka: .42, mataSempit: .55, lirikanY: .45, mulutLengkung: -.9, mulutBuka: .72, mulutLebar: .95, bibirGetar: 1, airMata: 1, rona: .55, gemetar: .65 },
    'takut-parah': { kilauMata: .45, alisY: 1, alisMiring: -.7, mataBuka: 1.35, mataPutih: .72, mulutLengkung: -.65, mulutBuka: .95, mulutLebar: .95, gigi: 1, keringat: 1, bibirGetar: 1, gemetar: 1 },
    'shock': { kilauMata: .35, alisY: .95, mataBuka: 1.25, mataPutih: 1, mulutLengkung: -.2, mulutBuka: .68, mulutLebar: .62, wajahPucat: .45, gemetar: .3 },
    'pingsan': { kilauMata: .12, alisMiring: -.35, mataBuka: .28, mataSempit: .55, lirikanY: .55, mulutLengkung: -.38, mulutLebar: .62, wajahPucat: 1, kantung: .65 },
    'mati': { kilauMata: .05, alisMiring: .25, mataBuka: .9, mataX: 1, mulutLengkung: -.3, mulutLebar: .62, wajahPucat: .75 },
  });
  // sakit pada lembar referensi bermata X; nama lama tetap sama.
  WAJAH.sakit = Object.assign({}, WAJAH.sakit, { mataX: .9, mataBuka: .85 });
  // parameter wajah pada intensitas 0..1 (0 = netral, 1 = penuh)
  function parameterWajah(ekspresi, intensitas) {
    const nama = normalisasiEkspresi(ekspresi);
    const i = intensitas == null ? 1 : Math.max(0, Math.min(1, intensitas));
    const target = Object.assign({}, WAJAH_DASAR, WAJAH[nama] || {});
    const hasil = {};
    for (const k of Object.keys(WAJAH_DASAR))
      hasil[k] = WAJAH_DASAR[k] + (target[k] - WAJAH_DASAR[k]) * i;
    hasil.ekspresi = nama;
    hasil.aksen = i > 0.08 ? normalisasiAksen(undefined, nama) : [];
    return hasil;
  }

  // --- lip-sync: bentuk mulut mengikuti bunyi huruf dialog ---
  // progres 0..1 = posisi ucapan di dalam teks; vokal menentukan bentuk
  // (a terbuka lebar, i melebar gigi terlihat, u/o membulat kecil,
  // e melebar sedang), m/b/p menutup, spasi/tanda baca = jeda.
  const BENTUK_HURUF = {
    a: { mulutBuka: .78, mulutLebar: .88, gigi: 0, rahang: .8 },
    i: { mulutBuka: .3, mulutLebar: 1.18, gigi: 1, rahang: .15 },
    u: { mulutBuka: .46, mulutLebar: .36, gigi: 0, rahang: .35 },
    e: { mulutBuka: .48, mulutLebar: .98, gigi: .7, rahang: .4 },
    o: { mulutBuka: .66, mulutLebar: .5, gigi: 0, rahang: .6 },
    m: { mulutBuka: .04, mulutLebar: .72, gigi: 0, rahang: 0 },
    b: { mulutBuka: .05, mulutLebar: .74, gigi: 0, rahang: 0 },
    p: { mulutBuka: .05, mulutLebar: .74, gigi: 0, rahang: 0 },
    s: { mulutBuka: .24, mulutLebar: 1.05, gigi: 1, rahang: .1 },
    z: { mulutBuka: .24, mulutLebar: 1.05, gigi: 1, rahang: .1 },
    f: { mulutBuka: .2, mulutLebar: .9, gigi: 1, rahang: .1 },
    v: { mulutBuka: .2, mulutLebar: .9, gigi: 1, rahang: .1 },
    w: { mulutBuka: .4, mulutLebar: .42, gigi: 0, rahang: .3 },
    r: { mulutBuka: .42, mulutLebar: .8, gigi: .4, rahang: .35 },
    l: { mulutBuka: .4, mulutLebar: .82, gigi: .5, rahang: .3 },
  };
  function bentukMulutBicara(teks, progres, t, level) {
    const s = String(teks || 'halo warga kampung kita').toLowerCase();
    const pos = Math.max(0, Math.min(0.999, progres == null
      ? ((t || 0) * 0.14) % 1 : progres));
    const idx = Math.floor(pos * s.length);
    const huruf = s[idx] || 'a';
    if (/[\s.,!?;:\-—]/.test(huruf))
      return { mulutBuka: .03, mulutLebar: .78, gigi: 0, rahang: 0, pipi: 0 };
    const b = BENTUK_HURUF[huruf] ||
      { mulutBuka: .36, mulutLebar: .8, gigi: .2, rahang: .28 };
    // denyut suku kata halus di atas bentuk hurufnya; bila level audio
    // dialog tersedia (ElevenLabs), bukaan mulut mengikuti kerasnya suara
    let denyut = 0.82 + 0.18 * Math.sin((t || 0) * 17 + idx * 2.1);
    if (level != null) denyut *= 0.18 + 0.95 * Math.max(0, Math.min(1, level));
    return { mulutBuka: b.mulutBuka * denyut, mulutLebar: b.mulutLebar,
      gigi: b.gigi, rahang: b.rahang * denyut, pipi: b.mulutBuka * .5 };
  }


  // =====================================================================
  // v2.0 — gerak natural berlapis (procedural motion layers)
  // Penyebab robotik sebelumnya: satu amplop simetris menskalakan SEMUA
  // sendi serempak (mata/kepala/badan/tangan mulai & berhenti bersama),
  // sinus global t yang sama untuk semua karakter, lintasan tangan
  // lurus antar pose, tanpa antisipasi/follow-through/berat badan.
  // Di bawah: fase gesture berurutan, lapisan terkoordinasi dengan
  // jeda antar bagian tubuh, arc Bezier, IK dua tulang + pole siku,
  // timing deterministik per karakter, emosi/idle kontekstual, preset
  // kualitas, dan director maksud -> parameter. Tangan kebanyakan
  // diam: gesture hanya menggerakkan lengan yang relevan + penyeimbang
  // badan kecil, tidak mengubah seluruh tubuh.
  // =====================================================================
  const lerpG = (a, b, t) => a + (b - a) * t;
  // hash deterministik id+konteks -> 0..1 (render konsisten antar frame/
  // seek, beda antar karakter; bukan Math.random)
  function hashDeterministik(teks) {
    let h = 2166136261;
    const str = String(teks == null ? '' : teks);
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  }
  function variasiKarakter(id, konteks) {
    const a = hashDeterministik(id + '|' + (konteks || ''));
    const b = hashDeterministik(konteks + '|' + id + '|b');
    const c = hashDeterministik(id + '|c|' + (konteks || ''));
    return {
      faktorDurasi: 0.88 + a * 0.26,          // 0.88..1.14
      fase: b * Math.PI * 2,
      amplitudo: 0.9 + c * 0.18,              // 0.90..1.08
      sisiDominan: a < 0.5 ? 'kiri' : 'kanan',
      jedaReaksi: 0.04 + b * 0.12,            // detik sebelum bereaksi
      miringBawaan: (c - 0.5) * 0.035,
    };
  }
  const EASING = {
    linear: t => t,
    halus: t => halus(t),
    masuk: t => t * t * t,
    keluar: t => 1 - Math.pow(1 - t, 3),
    masukKeluar: t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
    // overshoot sangat kecil lalu menetap (follow-through, bukan kartun)
    pegas: t => 1 + Math.sin(t * Math.PI * 1.15) * (1 - t) * 0.07 - (1 - t) * 0.0,
    antisipasi: t => t < 0.25 ? -Math.sin(t / 0.25 * Math.PI) * 0.08
      : halus((t - 0.25) / 0.75),
  };
  function easing(nama, t) {
    const f = EASING[nama] || EASING.halus;
    return f(jepit(t, 0, 1));
  }
  // durasi gesture bervariasi deterministik per karakter/konteks;
  // intensitas tinggi sedikit lebih cepat & besar, gaya lembut lebih lama
  function durasiGesture(nama, opsi) {
    opsi = opsi || {};
    const dasar = GESTURE[nama] || 2;
    const v = variasiKarakter(opsi.id || opsi.karakterId || 'karakter', nama);
    let d = dasar * v.faktorDurasi;
    if (opsi.intensity != null) d *= 1.08 - jepit(opsi.intensity, 0, 1.5) * 0.14;
    if (opsi.speed) d /= Math.max(0.25, opsi.speed);
    if (opsi.style === 'lembut' || opsi.gaya === 'lembut') d *= 1.18;
    if (opsi.style === 'semangat' || opsi.gaya === 'semangat') d *= 0.86;
    if (opsi.style === 'formal' || opsi.gaya === 'formal') d *= 1.08;
    return Math.max(0.35, d);
  }

  // --- fase gesture: persiapan -> antisipasi -> utama -> kontak ->
  // follow-through -> pemulihan. Batas fase bergeser sedikit per
  // karakter (hash) sehingga dua karakter tidak bergerak serempak.
  const FASE_URUTAN = ['persiapan', 'antisipasi', 'utama', 'kontak',
    'follow-through', 'pemulihan'];
  const BATAS_FASE = {
    // [persiapan, antisipasi, utama, kontak, follow] akhir tiap fase
    'ambil': [0.10, 0.20, 0.52, 0.68, 0.82],
    'ambil-gelas': [0.10, 0.20, 0.52, 0.68, 0.82],
    'serahkan': [0.08, 0.16, 0.46, 0.66, 0.82],
    'menunjuk': [0.08, 0.15, 0.40, 0.70, 0.85],
    'lambai': [0.08, 0.16, 0.38, 0.72, 0.86],
    'jabat-tangan': [0.08, 0.16, 0.44, 0.70, 0.84],
    'menangkap': [0.10, 0.22, 0.50, 0.66, 0.84],
    'melempar': [0.10, 0.30, 0.52, 0.62, 0.85],
    'menendang-bola': [0.10, 0.32, 0.55, 0.65, 0.86],
    'lompat': [0.16, 0.24, 0.55, 0.72, 0.88],
    'angguk': [0.10, 0.18, 0.48, 0.64, 0.84],
  };
  const BATAS_FASE_BAWAAN = [0.09, 0.18, 0.46, 0.68, 0.84];
  function amplopFase(pr, batas) {
    // nilai kunci kontinu: diam -> mundur kecil (antisipasi) -> naik
    // ke kontak -> overshoot follow-through -> pulih asimetris ke 0
    const kunci = [[0, 0], [batas[0], 0.02], [batas[1], -0.07],
      [batas[2], 0.96], [batas[3], 1.0], [batas[4], 0.64], [1, 0]];
    for (let i = 1; i < kunci.length; i++) {
      if (pr <= kunci[i][0]) {
        const [x0, y0] = kunci[i - 1], [x1, y1] = kunci[i];
        const t = x1 - x0 < 1e-9 ? 1 : (pr - x0) / (x1 - x0);
        // naik: ease-out (cepat berangkat, melambat ke kontak);
        // turun/pulih: ease-in-out lebih lama (asimetris)
        const e = easing('halus', t);  // melambat ke kontak & saat pulih
        return lerpG(y0, y1, e);
      }
    }
    return 0;
  }
  function faseGesture(nama, progres, opsi) {
    opsi = opsi || {};
    const pr = jepit(progres || 0, 0, 1);
    const v = variasiKarakter(opsi.id || opsi.karakterId || 'karakter', nama);
    const geser = (v.faktorDurasi - 1) * 0.35;   // batas fase per karakter
    const batas = (BATAS_FASE[nama] || BATAS_FASE_BAWAAN)
      .map((b, i) => jepit(b + geser * (i === 0 || i === 4 ? 0.4 : 1), 0.02, 0.97));
    let idx = FASE_URUTAN.length - 1;
    for (let i = 0; i < batas.length; i++) if (pr < batas[i]) { idx = i; break; }
    if (pr >= 1) idx = FASE_URUTAN.length - 1;
    const awalFase = idx === 0 ? 0 : batas[idx - 1];
    const akhirFase = idx < batas.length ? batas[idx] : 1;
    // lapisan dengan jeda: mata memimpin, kepala menyusul, badan
    // penyeimbang, lengan utama, tangan/pergelangan paling akhir
    const bobotPada = jeda => amplopFase(jepit(pr + jeda, 0, 1), batas);
    return {
      fase: pr >= 1 ? 'selesai' : FASE_URUTAN[idx],
      indeksFase: idx,
      progres: pr,
      progresFase: akhirFase - awalFase < 1e-9 ? 1
        : jepit((pr - awalFase) / (akhirFase - awalFase), 0, 1),
      bobot: amplopFase(pr, batas),
      bobotMata: bobotPada(0.07),
      bobotKepala: bobotPada(0.035),
      bobotBadan: bobotPada(0.0) * 0.55,   // badan hanya penyeimbang
      bobotLengan: bobotPada(-0.015),
      bobotTangan: bobotPada(-0.045),
      kontak: FASE_URUTAN[idx] === 'kontak',
      batas,
    };
  }

  // --- arc tangan: Bezier kubik, tidak lurus, tidak menembus badan ---
  function titikArcTangan(awal, akhir, progres, opsi) {
    opsi = opsi || {};
    const t = easing(opsi.easing || 'masukKeluar', progres || 0);
    const jarak = Math.hypot(akhir.x - awal.x, akhir.y - awal.y, akhir.z - awal.z);
    const angkat = opsi.tinggi == null ? Math.min(0.34, jarak * 0.28) : opsi.tinggi;
    const keluar = opsi.keluar == null ? Math.min(0.22, jarak * 0.18) : opsi.keluar;
    const sisi = opsi.sisi === 'kiri' ? 1 : -1;
    // titik kontrol: naik + menjauh dari sumbu badan (x relatif badan)
    const badan = opsi.badan || { x: 0, z: 0, radius: 0.34 };
    const jauhDariBadan = (p, dorong) => {
      let dx = p.x - badan.x, dz = p.z - badan.z;
      let d = Math.hypot(dx, dz);
      const min = (badan.radius || 0.34) + 0.06;
      if (d < min) {
        if (d < 1e-6) { dx = sisi; dz = 0.35; d = Math.hypot(dx, dz); }
        const skala = (min + (dorong || 0)) / d;
        return { x: badan.x + dx * skala, y: p.y, z: badan.z + dz * skala };
      }
      return { x: p.x + dx / d * (dorong || 0), y: p.y,
        z: p.z + dz / d * (dorong || 0) };
    };
    const c1 = jauhDariBadan({ x: lerpG(awal.x, akhir.x, 0.28) + sisi * keluar * 0.4,
      y: lerpG(awal.y, akhir.y, 0.28) + angkat, z: lerpG(awal.z, akhir.z, 0.28) }, keluar * 0.5);
    const c2 = jauhDariBadan({ x: lerpG(awal.x, akhir.x, 0.74) + sisi * keluar * 0.25,
      y: lerpG(awal.y, akhir.y, 0.74) + angkat * 0.72, z: lerpG(awal.z, akhir.z, 0.74) }, keluar * 0.35);
    const u = 1 - t;
    const titik = {
      x: u*u*u*awal.x + 3*u*u*t*c1.x + 3*u*t*t*c2.x + t*t*t*akhir.x,
      y: u*u*u*awal.y + 3*u*u*t*c1.y + 3*u*t*t*c2.y + t*t*t*akhir.y,
      z: u*u*u*awal.z + 3*u*u*t*c1.z + 3*u*t*t*c2.z + t*t*t*akhir.z,
    };
    // simpangan dari garis lurus (bukti arc, untuk debug/uji)
    const lurus = { x: lerpG(awal.x, akhir.x, t), y: lerpG(awal.y, akhir.y, t),
      z: lerpG(awal.z, akhir.z, t) };
    return Object.assign(titik, { kontrol: [c1, c2],
      simpangan: Math.hypot(titik.x - lurus.x, titik.y - lurus.y, titik.z - lurus.z) });
  }

  // --- IK lengan natural: dua tulang 3D + elbow pole + pergelangan ---
  // bahu/target {x,y,z} dunia (karakter menghadap +Z). Pole siku bawaan
  // ke bawah-belakang-luar: siku tidak pernah menekuk ke arah aneh.
  function ikTanganNatural(bahu, target, opsi) {
    opsi = opsi || {};
    const L1 = opsi.L1 || 0.4875, L2 = opsi.L2 || 0.4875;
    const sisi = opsi.sisi === 'kiri' ? 1 : -1;
    // contact constraint: dekat fase kontak target dikunci ke titik kontak
    let sasaran = { x: target.x, y: target.y, z: target.z };
    if (opsi.kontakTitik && opsi.bobotKontak > 0) {
      const w = jepit(opsi.bobotKontak, 0, 1);
      sasaran = { x: lerpG(sasaran.x, opsi.kontakTitik.x, w),
        y: lerpG(sasaran.y, opsi.kontakTitik.y, w),
        z: lerpG(sasaran.z, opsi.kontakTitik.z, w) };
    }
    let dx = sasaran.x - bahu.x, dy = sasaran.y - bahu.y, dz = sasaran.z - bahu.z;
    let d = Math.hypot(dx, dy, dz);
    const maks = (L1 + L2) * 0.995, mins = Math.abs(L1 - L2) + 0.04;
    const tercapai = d <= maks;
    const dJepit = jepit(d, mins, maks);
    if (d < 1e-9) { dx = 0; dy = -1; dz = 0; d = 1; }
    const ux = dx / d, uy = dy / d, uz = dz / d;
    const tangan = { x: bahu.x + ux * dJepit, y: bahu.y + uy * dJepit,
      z: bahu.z + uz * dJepit };
    // jarak bahu->proyeksi siku sepanjang sumbu, tinggi siku dari sumbu
    const a = (L1 * L1 - L2 * L2 + dJepit * dJepit) / (2 * dJepit);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const pole = opsi.pole || { x: sisi * 0.55, y: -1, z: -0.45 };
    // komponen pole tegak lurus sumbu bahu->tangan
    let px = pole.x - ux * (pole.x * ux + pole.y * uy + pole.z * uz);
    let py = pole.y - uy * (pole.x * ux + pole.y * uy + pole.z * uz);
    let pz = pole.z - uz * (pole.x * ux + pole.y * uy + pole.z * uz);
    let pd = Math.hypot(px, py, pz);
    if (pd < 1e-6) { px = sisi; py = -0.4; pz = -0.3; pd = Math.hypot(px, py, pz); }
    const siku = { x: bahu.x + ux * a + px / pd * h,
      y: bahu.y + uy * a + py / pd * h,
      z: bahu.z + uz * a + pz / pd * h };
    // sudut pose dari vektor lengan atas & bawah (konvensi gesture.js)
    const atas = { x: siku.x - bahu.x, y: siku.y - bahu.y, z: siku.z - bahu.z };
    const bawah = { x: tangan.x - siku.x, y: tangan.y - siku.y, z: tangan.z - siku.z };
    const bahuX = -Math.atan2(atas.z, -atas.y);
    const bahuZ = Math.atan2(Math.abs(atas.x), Math.hypot(atas.y, atas.z));
    const cosSiku = jepit((atas.x * bawah.x + atas.y * bawah.y + atas.z * bawah.z) /
      (Math.max(1e-9, Math.hypot(atas.x, atas.y, atas.z)) *
       Math.max(1e-9, Math.hypot(bawah.x, bawah.y, bawah.z))), -1, 1);
    const sikuX = -Math.acos(cosSiku);
    // orientasi pergelangan: menyelaraskan telapak ke normal kontak
    // bila ada, selain itu mengikuti lengan bawah dengan lag kecil
    let pergelanganX = jepit(sikuX * 0.18, -0.6, 0.6);
    if (opsi.normalKontak) {
      const n = opsi.normalKontak;
      pergelanganX = jepit(-Math.atan2(n.z || 0, -(n.y || 0)) - bahuX - sikuX,
        -1.1, 1.1);
    }
    const jarakKontak = opsi.kontakTitik
      ? Math.hypot(tangan.x - opsi.kontakTitik.x, tangan.y - opsi.kontakTitik.y,
          tangan.z - opsi.kontakTitik.z) : d;
    return { siku, tangan, tercapai, jarak: d,
      bahuX, bahuZ, sikuX, pergelanganX,
      kontak: jarakKontak < 0.09,
      genggaman: jepit(1 - jarakKontak / 0.35, 0, 1) };
  }
  // Rangkaian ambil gelas berurutan: mata -> bahu -> lengan -> siku ->
  // pergelangan -> kontak -> genggaman, tangan menyusuri arc.
  function rangkaianAmbil(progres, opsi) {
    opsi = opsi || {};
    const f = faseGesture('ambil', progres, opsi);
    const awal = opsi.awal || { x: -0.42, y: 1.15, z: 0.08 };
    const gelas = opsi.gelas || opsi.target || { x: -0.25, y: 1.45, z: 0.55 };
    const bahu = opsi.bahu || { x: -0.36, y: 2.11, z: 0 };
    const sisi = opsi.sisi || (gelas.x >= 0 ? 'kiri' : 'kanan');
    const capai = jepit((progres - 0.14) / 0.46, 0, 1);   // tangan bergerak di fase utama
    const titik = titikArcTangan(awal, gelas, capai,
      { sisi, badan: opsi.badan });
    const ik = ikTanganNatural(bahu, titik, { sisi,
      kontakTitik: gelas, bobotKontak: f.kontak ? 1 : capai * 0.35,
      normalKontak: opsi.normalKontak || { x: 0, y: 1, z: 0.25 } });
    const urutan = [
      { tahap: 'mata', bobot: f.bobotMata },
      { tahap: 'bahu', bobot: f.bobotLengan },
      { tahap: 'lengan', bobot: jepit(f.bobotLengan * 1.05, -0.1, 1) },
      { tahap: 'siku', bobot: f.bobotTangan },
      { tahap: 'pergelangan', bobot: jepit((progres - 0.34) / 0.3, 0, 1) },
      { tahap: 'kontak', bobot: f.kontak ? 1 : jepit((progres - 0.5) / 0.14, 0, 1) },
      { tahap: 'genggaman', bobot: jepit((progres - 0.58) / 0.16, 0, 1) },
    ];
    return { fase: f.fase, tangan: ik.tangan, siku: ik.siku,
      bahuX: ik.bahuX, bahuZ: ik.bahuZ, sikuX: ik.sikuX,
      pergelanganX: ik.pergelanganX, kontak: ik.kontak && progres > 0.5,
      genggaman: urutan[6].bobot * ik.genggaman, urutan,
      condongBadan: 0.14 * f.bobotBadan / 0.55 * jepit(capai + 0.2, 0, 1),
      kepalaX: 0.16 * f.bobotKepala };
  }

  // --- berat badan / keseimbangan & idle kontekstual & emosi ---
  function geserBeratBadan(t, opsi) {
    opsi = opsi || {};
    const v = variasiKarakter(opsi.id || 'karakter', 'berat');
    // ritme tidak teratur: dua sinus tak seirama, bukan metronom
    const s = Math.sin(t * 0.37 + v.fase) * 0.72 +
      Math.sin(t * 0.149 + v.fase * 2.3) * 0.5;
    const amp = (opsi.intensitas == null ? 1 : opsi.intensitas);
    return { akarX: s * 0.02 * amp, badanZ: v.miringBawaan + s * 0.02 * amp,
      lututKiriX: 0.03 + Math.max(0, s) * 0.045 * amp,
      lututKananX: 0.03 + Math.max(0, -s) * 0.045 * amp,
      tumpuan: s > 0.28 ? 'kiri' : s < -0.28 ? 'kanan' : 'tengah', nilai: s };
  }
  function idleKontekstual(jenis, t, opsi) {
    opsi = opsi || {};
    const v = variasiKarakter(opsi.id || 'karakter', 'idle:' + jenis);
    const f = v.fase, p = {};
    const berat = geserBeratBadan(t, opsi);
    p.akarX = berat.akarX; p.badanZ = berat.badanZ;
    p.lututKiriX = berat.lututKiriX; p.lututKananX = berat.lututKananX;
    if (jenis === 'menunggu') {
      p.kepalaY = Math.pow(Math.max(0, Math.sin(t * 0.31 + f)), 3) * 0.42;
      p.badanY = Math.pow(Math.max(0, Math.sin(t * 0.31 + f - 0.5)), 3) * 0.13;
      p.pergelanganKakiKananX = Math.abs(Math.sin(t * 3.0 + f)) * 0.09;
      p.bahuKiriZ = 0.1; p.bahuKananZ = 0.1;      // tangan diam di samping
    } else if (jenis === 'mendengarkan') {
      p.kepalaX = 0.04 + Math.pow(Math.max(0,
        Math.sin(t * 0.85 + f + Math.sin(t * 0.21) * 2)), 4) * 0.09;
      p.kepalaZ = 0.03 + Math.sin(t * 0.55 + f) * 0.02;
      p.badanX = 0.045;                            // condong sedikit ke pembicara
      p.bahuKiriX = 0.01; p.bahuKananX = -0.01;    // tangan hampir diam total
    } else if (jenis === 'berpikir') {
      p.kepalaX = 0.17; p.kepalaY = 0.2 + Math.sin(t * 0.4 + f) * 0.05;
      p.kepalaZ = 0.06; p.badanX = 0.05;
    } else if (jenis === 'gugup') {
      p.badanZ += Math.sin(t * 1.1 + f) * 0.028;
      p.pergelanganKananX = Math.sin(t * 5.0 + f) * 0.08;  // jari gelisah kecil
      p.kepalaY = Math.sin(t * 0.72 + f) * 0.13;
      p.bahuKiriZ = 0.16; p.bahuKananZ = 0.16;
    } else {                                       // santai
      p.kepalaY = Math.sin(t * 0.27 + f) * 0.09;
      p.kepalaZ = Math.sin(f) * 0.02 + Math.sin(t * 0.66 + f) * 0.013;
      p.bahuKiriX = Math.sin(t * 1.35 + f) * 0.018;
      p.bahuKananX = -Math.sin(t * 1.35 + f) * 0.018;
      p.bahuKiriZ = 0.09; p.bahuKananZ = 0.09;
    }
    return p;
  }
  const EMOSI_TUBUH = {
    // offset pose penuh (intensitas 1); tangan sengaja kecil/diam
    sedih: { badanX: 0.13, kepalaX: 0.17, kepalaZ: 0.04, bahuKiriZ: -0.035,
      bahuKananZ: -0.035, sikuKiriX: -0.05, sikuKananX: -0.05, akarY: -0.035 },
    gugup: { badanX: 0.05, kepalaY: 0.1, bahuKiriZ: 0.09, bahuKananZ: 0.09,
      sikuKiriX: -0.22, sikuKananX: -0.22, badanZ: 0.03 },
    marah: { badanX: 0.09, kepalaX: 0.06, bahuKiriZ: 0.15, bahuKananZ: 0.15,
      sikuKiriX: -0.38, sikuKananX: -0.38, akarY: 0.012 },
    lelah: { badanX: 0.11, kepalaX: 0.15, bahuKiriZ: -0.04, bahuKananZ: -0.04,
      sikuKiriX: -0.03, sikuKananX: -0.03, akarY: -0.045, lututKiriX: 0.07,
      lututKananX: 0.07 },
    senang: { badanX: -0.025, kepalaX: -0.04, kepalaZ: 0.03, bahuKiriZ: 0.06,
      bahuKananZ: 0.06, akarY: 0.015 },
    canggung: { badanX: 0.06, kepalaX: 0.16, kepalaY: 0.14, kepalaZ: 0.07,
      bahuKiriZ: -0.02, bahuKananZ: -0.02, sikuKiriX: -0.18, sikuKananX: -0.18,
      badanZ: 0.025 },
  };
  const EMOSI_ALIAS = { menangis: 'sedih', terharu: 'sedih', cemas: 'gugup',
    takut: 'gugup', kesal: 'marah', jengkel: 'marah', mengantuk: 'lelah',
    mager: 'lelah', tersenyum: 'senang', tertawa: 'senang', malu: 'canggung',
    sungkan: 'canggung' };
  function emosiBahasaTubuh(emosi, intensitas, t, opsi) {
    opsi = opsi || {};
    const nama = EMOSI_ALIAS[emosi] || emosi;
    const dasar = EMOSI_TUBUH[nama] || {};
    const i = intensitas == null ? 1 : jepit(intensitas, 0, 1.5);
    const v = variasiKarakter(opsi.id || 'karakter', 'emosi:' + nama);
    const p = {};
    for (const k of Object.keys(dasar)) p[k] = dasar[k] * i * v.amplitudo;
    // micro acting per emosi (kecil, tidak loop persis)
    const tt = t || 0;
    if (nama === 'sedih') p.badanX = (p.badanX || 0) +
      Math.pow(Math.max(0, Math.sin(tt * 0.42 + v.fase)), 3) * 0.028 * i;
    else if (nama === 'gugup') p.pergelanganKananX =
      Math.sin(tt * 5.1 + v.fase) * 0.07 * i;
    else if (nama === 'marah') p.badanZ = (p.badanZ || 0) +
      Math.sin(tt * 7.6 + v.fase) * 0.008 * i;
    else if (nama === 'lelah') p.kepalaX = (p.kepalaX || 0) +
      Math.pow(Math.max(0, Math.sin(tt * 0.8 + v.fase)), 3) * 0.13 * i;
    else if (nama === 'senang') p.akarY = (p.akarY || 0) +
      Math.abs(Math.sin(tt * 2.2 + v.fase)) * 0.012 * i;
    else if (nama === 'canggung') p.badanZ = (p.badanZ || 0) +
      Math.sin(tt * 1.6 + v.fase) * 0.016 * i;
    return p;
  }
  // koordinasi tatap: mata dulu & penuh, kepala menyusul, badan terakhir
  function koordinasiTatap(lihatYaw, lihatPitch, waktuSejakLihat) {
    const t = waktuSejakLihat == null ? 9 : Math.max(0, waktuSejakLihat);
    const yaw = jepit(lihatYaw || 0, -1.3, 1.3);
    const pitch = jepit(lihatPitch || 0, -0.6, 0.7);
    const wMata = easing('keluar', t / 0.12);
    const wKepala = easing('masukKeluar', (t - 0.09) / 0.38);
    const wBadan = easing('masukKeluar', (t - 0.24) / 0.55);
    return { mataX: jepit(yaw * 1.35, -1, 1) * wMata,
      mataY: jepit(pitch * 1.4, -1, 1) * wMata,
      kepalaY: yaw * 0.66 * wKepala, kepalaX: pitch * 0.6 * wKepala,
      badanY: yaw * 0.2 * wBadan, bobotMata: wMata,
      bobotKepala: wKepala, bobotBadan: wBadan };
  }

  // --- preset kualitas gerak (parameter hitung, bukan cuma label) ---
  const PRESET_KUALITAS = {
    preview: { nama: 'Preview', lapisan: 2, microActing: 0, secondary: 0,
      substepBlend: 1, arcTitik: 6, ikIterasi: 1 },
    standard: { nama: 'Standard', lapisan: 5, microActing: 0.55,
      secondary: 0.6, substepBlend: 2, arcTitik: 14, ikIterasi: 2 },
    cinematic: { nama: 'Cinematic', lapisan: 8, microActing: 1,
      secondary: 1, substepBlend: 4, arcTitik: 28, ikIterasi: 3 },
  };
  function presetKualitas(nama) {
    const kunci = String(nama || 'standard').toLowerCase();
    return PRESET_KUALITAS[kunci] || PRESET_KUALITAS.standard;
  }

  /*
   * Lapisan gerak terkoordinasi: offset per lapisan tubuh.
   * keadaan: {id, animasi, postur, gesture, gestureT, gestureDurasi,
   *   ekspresi/emosi, ekspresiIntensitas, idleKonteks, lihatYaw,
   *   lihatPitch, waktuSejakLihat, bawaObjek, sisiBawa, kualitas,
   *   kecepatan, beban}
   * Gesture hanya menyentuh lengan relevan (+kepala/badan penyeimbang
   * kecil); membawa objek mengunci lengan pembawa (kontak terjaga)
   * dan gesture pindah ke tangan bebas.
   */
  function lapisanGerak(keadaan, t) {
    keadaan = keadaan || {};
    t = t || 0;
    const id = keadaan.id || keadaan.karakterId || 'karakter';
    const kualitas = presetKualitas(keadaan.kualitas);
    const v = variasiKarakter(id, keadaan.gesture || keadaan.animasi || 'idle');
    const bergerak = keadaan.animasi === 'jalan' || keadaan.animasi === 'lari';
    const idle = bergerak ? {} : idleKontekstual(
      keadaan.idleKonteks || (keadaan.animasi === 'ngobrol'
        ? 'mendengarkan' : 'santai'), t, { id });
    const emosi = emosiBahasaTubuh(keadaan.emosi || keadaan.ekspresi,
      keadaan.ekspresiIntensitas, t, { id });
    const tatap = keadaan.lihatYaw != null
      ? koordinasiTatap(keadaan.lihatYaw, keadaan.lihatPitch,
          keadaan.waktuSejakLihat) : null;
    const napas = Math.sin(t * 2.05 + v.fase);
    const fase = keadaan.gesture && GESTURE[keadaan.gesture]
      ? faseGesture(keadaan.gesture,
          (keadaan.gestureT || 0) /
            (keadaan.gestureDurasi || durasiGesture(keadaan.gesture, { id })),
          { id }) : null;
    const bawa = !!(keadaan.bawaObjek || keadaan.pegangObjek || keadaan.beban);
    const sisiBawa = keadaan.sisiBawa === 'kiri' ? 'Kiri' : 'Kanan';
    const sisiBebas = sisiBawa === 'Kiri' ? 'Kanan' : 'Kiri';
    const micro = kualitas.microActing;
    const lapisan = {
      kualitas: kualitas.nama,
      base: { akarY: (emosi.akarY || 0) + napas * 0.004,
        akarX: idle.akarX || 0, squash: napas * 0.006 * kualitas.secondary },
      root: { akarX: idle.akarX || 0, akarY: emosi.akarY || 0 },
      body: { badanX: (idle.badanX || 0) + (emosi.badanX || 0) +
          (bawa ? -0.035 : 0),
        badanY: (idle.badanY || 0) + (tatap ? tatap.badanY : 0),
        badanZ: (idle.badanZ || 0) + (emosi.badanZ || 0) +
          (bawa ? (sisiBawa === 'Kanan' ? 0.045 : -0.045) : 0) },
      arm: {}, hand: {},
      head: { kepalaX: (idle.kepalaX || 0) + (emosi.kepalaX || 0) +
          (tatap ? tatap.kepalaX : 0),
        kepalaY: (idle.kepalaY || 0) + (emosi.kepalaY || 0) +
          (tatap ? tatap.kepalaY : 0),
        kepalaZ: (idle.kepalaZ || 0) + (emosi.kepalaZ || 0) },
      eye: { mataX: tatap ? tatap.mataX : Math.sin(t * 0.4 + v.fase) * 0.12,
        mataY: tatap ? tatap.mataY : 0,
        kedip: Math.pow(Math.max(0, Math.sin(t * 0.9 + v.fase * 3)), 24) },
      secondary: { napas,
        bahuZ: napas * 0.008 * kualitas.secondary,
        followThrough: fase ? Math.max(0, fase.bobotTangan - fase.bobotLengan)
          * kualitas.secondary : 0,
        microKepala: Math.sin(t * 1.7 + v.fase * 2) * 0.006 * micro,
        microTangan: Math.sin(t * 2.3 + v.fase) * 0.008 * micro },
      fase, bawaObjek: bawa, kontakTerjaga: bawa,
    };
    for (const sisi of ['Kiri', 'Kanan']) {
      lapisan.arm['bahu' + sisi + 'X'] = idle['bahu' + sisi + 'X'] || 0;
      lapisan.arm['bahu' + sisi + 'Z'] = (idle['bahu' + sisi + 'Z'] == null
        ? 0.09 : idle['bahu' + sisi + 'Z']) + (emosi['bahu' + sisi + 'Z'] || 0);
      lapisan.arm['siku' + sisi + 'X'] = -0.14 + (emosi['siku' + sisi + 'X'] || 0);
      lapisan.hand['pergelangan' + sisi + 'X'] =
        (idle['pergelangan' + sisi + 'X'] || 0) +
        (emosi['pergelangan' + sisi + 'X'] || 0) +
        lapisan.secondary.microTangan * (sisi === 'Kiri' ? 1 : -1);
    }
    if (bawa) {
      // lengan pembawa terkunci ke pose pegang: kontak objek terjaga
      // walau berjalan/gesture; hanya ayunan sangat kecil mengikuti langkah
      lapisan.arm['bahu' + sisiBawa + 'X'] = -0.52 +
        (bergerak ? Math.sin(t * 5.6 + v.fase) * 0.02 : 0);
      lapisan.arm['siku' + sisiBawa + 'X'] = -0.92;
      lapisan.arm['bahu' + sisiBawa + 'Z'] = 0.14;
      lapisan.hand['pergelangan' + sisiBawa + 'X'] = -0.08;
    }
    if (fase) {
      // gesture di tangan bebas (atau kanan bila tidak membawa)
      const sisiGesture = bawa ? sisiBebas : 'Kanan';
      lapisan.sisiGesture = sisiGesture;
      lapisan.arm['bahu' + sisiGesture + 'X'] += -0.85 * fase.bobotLengan *
        v.amplitudo;
      lapisan.arm['siku' + sisiGesture + 'X'] += -0.35 * fase.bobotTangan;
      lapisan.head.kepalaX += 0.05 * fase.bobotKepala;
      lapisan.body.badanX += 0.045 * fase.bobotBadan / 0.55;
      lapisan.body.badanY += -0.05 * fase.bobotBadan / 0.55;
    }
    return lapisan;
  }
  // gabungkan lapisan jadi offset pose datar (kunci KUNCI + mata)
  function poseDariLapisan(lapisan) {
    const p = {};
    for (const nama of ['base', 'body', 'arm', 'hand', 'head'])
      Object.assign(p, lapisan[nama]);
    p.mataX = lapisan.eye.mataX; p.mataY = lapisan.eye.mataY;
    return p;
  }

  // --- blending & inertia: pegas per kelompok sendi, anti teleport ---
  function blendPose(poseA, poseB, t, opsi) {
    opsi = opsi || {};
    const hasil = {};
    const kunci = new Set([...Object.keys(poseA || {}),
      ...Object.keys(poseB || {})]);
    for (const k of kunci) {
      // jeda per kelompok: mata/kepala dulu, tangan terakhir
      let jeda = 0;
      if (k.startsWith('pergelangan') || k.startsWith('siku')) jeda = 0.12;
      else if (k.startsWith('bahu')) jeda = 0.07;
      else if (k.startsWith('badan')) jeda = 0.04;
      const lokal = jepit(((t || 0) - jeda) / Math.max(0.05, 1 - jeda), 0, 1);
      hasil[k] = lerpG(poseA[k] || 0, poseB[k] || 0,
        easing(opsi.easing || 'masukKeluar', lokal));
    }
    return hasil;
  }
  function buatPencampurGerak(opsi) {
    opsi = opsi || {};
    const kualitas = presetKualitas(opsi.kualitas);
    let pose = poseKosong(), kecepatan = {};
    const kekakuan = k => k.startsWith('mata') ? 180
      : k.startsWith('kepala') ? 55
      : k.startsWith('pergelangan') || k.startsWith('siku') ? 38
      : k.startsWith('bahu') ? 46
      : k.startsWith('badan') || k.startsWith('akar') ? 30 : 44;
    return {
      get pose() { return Object.assign({}, pose); },
      reset(poseBaru) { pose = Object.assign(poseKosong(), poseBaru || {});
        kecepatan = {}; },
      // pegas teredam per sendi: punya momentum, follow-through kecil,
      // perubahan target mendadak tidak pernah jadi lompatan pose
      update(target, dt) {
        dt = jepit(dt || 1 / 30, 0.001, 0.1);
        const sub = kualitas.substepBlend;
        for (let s = 0; s < sub; s++) {
          const h = dt / sub;
          for (const k of Object.keys(target)) {
            const kaku = kekakuan(k);
            const redam = 2 * Math.sqrt(kaku) * 0.86;  // sedikit underdamped
            const v = kecepatan[k] || 0;
            const a = (target[k] - (pose[k] || 0)) * kaku - v * redam;
            kecepatan[k] = v + a * h;
            pose[k] = (pose[k] || 0) + kecepatan[k] * h;
          }
        }
        return Object.assign({}, pose);
      },
    };
  }

  // --- context-aware director: maksud -> parameter runtime ---
  const MAKSUD = {
    jalan: { animasi: 'jalan', gesture: null, postur: 'berdiri' },
    ambil: { animasi: 'idle', gesture: 'ambil', postur: 'berdiri' },
    serahkan: { animasi: 'idle', gesture: 'serahkan', postur: 'berdiri' },
    dengarkan: { animasi: 'ngobrol', gesture: 'mendengarkan', postur: 'berdiri',
      idleKonteks: 'mendengarkan' },
    tunjuk: { animasi: 'idle', gesture: 'menunjuk', postur: 'berdiri' },
    pikir: { animasi: 'idle', gesture: 'berpikir', postur: 'berdiri',
      idleKonteks: 'berpikir' },
    menoleh: { animasi: 'idle', gesture: 'menoleh', postur: 'berdiri' },
    duduk: { animasi: 'idle', gesture: null, postur: 'duduk' },
    bangkit: { animasi: 'idle', gesture: 'bangun', postur: 'berdiri' },
    bicara: { animasi: 'ngobrol', gesture: null, postur: 'berdiri',
      idleKonteks: 'mendengarkan' },
  };
  function terjemahMaksud(maksud) {
    maksud = maksud || {};
    const nama = String(maksud.maksud || 'dengarkan').toLowerCase();
    const dasar = MAKSUD[nama] || MAKSUD.dengarkan;
    const intensity = maksud.intensity == null ? 0.65
      : jepit(maksud.intensity, 0, 1.5);
    const speed = maksud.speed == null ? 1 : Math.max(0.25, maksud.speed);
    const style = maksud.style || maksud.gaya || 'santai';
    const tangan = maksud.handPreference === 'kiri' ? 'kiri' : 'kanan';
    const id = maksud.id || maksud.karakterId || 'karakter';
    const durasi = maksud.duration || maksud.durasi ||
      (dasar.gesture ? durasiGesture(dasar.gesture,
        { id, intensity, speed, style }) : null);
    // target: yaw langsung, atau titik {x,z} relatif {dari:{x,z},hadap}
    let lihatYaw = null, lihatPitch = 0;
    if (typeof maksud.target === 'number') lihatYaw = maksud.target;
    else if (maksud.target && maksud.dari) {
      lihatYaw = Math.atan2(maksud.target.x - maksud.dari.x,
        maksud.target.z - maksud.dari.z) - (maksud.hadap || 0);
      while (lihatYaw > Math.PI) lihatYaw -= Math.PI * 2;
      while (lihatYaw < -Math.PI) lihatYaw += Math.PI * 2;
      if (maksud.target.y != null)
        lihatPitch = Math.atan2(2.1 - maksud.target.y,
          Math.max(0.5, Math.hypot(maksud.target.x - maksud.dari.x,
            maksud.target.z - maksud.dari.z)));
    }
    const keadaan = { id, animasi: dasar.animasi, postur: dasar.postur,
      gesture: dasar.gesture, gestureDurasi: durasi,
      idleKonteks: dasar.idleKonteks || 'santai',
      ekspresiIntensitas: intensity, lihatYaw, lihatPitch,
      sisiGesture: tangan, kualitas: maksud.kualitas || 'standard' };
    return { maksud: nama, gesture: dasar.gesture, postur: dasar.postur,
      animasi: dasar.animasi, durasi, intensity, speed, style,
      handPreference: tangan, lihatYaw, lihatPitch,
      fase: dasar.gesture ? faseGesture(dasar.gesture, 0, { id }) : null,
      parameter: { amplitudo: 0.55 + intensity * 0.55,
        kecepatan: speed, jedaReaksi: variasiKarakter(id, nama).jedaReaksi,
        tanganUtama: tangan, tanganLainDiam: true },
      keadaan };
  }


  // CCD IK iteratif terbatas (pola CCDIKSolver dari contoh resmi
  // webgl_animation_skinning_ik): putar tiap sendi bergantian dari
  // ujung ke pangkal agar tangan mengejar target, dengan batas sudut
  // per iterasi agar tidak patah. Rantai 2D bidang bahu->target.
  function ccdIkTangan(bahu, sikuAwal, tanganAwal, target, opsi) {
    opsi = opsi || {};
    const iterasi = Math.max(1, Math.min(24, opsi.iterasi || 12));
    const batas = opsi.batasSudut || 0.35; // rad per sendi per iterasi
    let siku = { x: sikuAwal.x, y: sikuAwal.y, z: sikuAwal.z || 0 };
    let tangan = { x: tanganAwal.x, y: tanganAwal.y, z: tanganAwal.z || 0 };
    const putar = (titik, pusat, sudut) => {
      const dx = titik.x - pusat.x, dy = titik.y - pusat.y;
      const c = Math.cos(sudut), sn = Math.sin(sudut);
      return { x: pusat.x + dx * c - dy * sn,
        y: pusat.y + dx * sn + dy * c, z: titik.z };
    };
    const sudutKe = (pusat, dari, ke) => {
      let a = Math.atan2(ke.y - pusat.y, ke.x - pusat.x) -
        Math.atan2(dari.y - pusat.y, dari.x - pusat.x);
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      return Math.max(-batas, Math.min(batas, a));
    };
    let galat = Math.hypot(target.x - tangan.x, target.y - tangan.y);
    for (let i = 0; i < iterasi && galat > 0.005; i++) {
      tangan = putar(tangan, siku, sudutKe(siku, tangan, target));
      const aBahu = sudutKe(bahu, tangan, target);
      siku = putar(siku, bahu, aBahu);
      tangan = putar(tangan, bahu, aBahu);
      galat = Math.hypot(target.x - tangan.x, target.y - tangan.y);
    }
    return { siku, tangan, galat, tercapai: galat <= 0.02 };
  }

  global.Gesture = { hitung, poseKosong, KUNCI, GESTURE, TAHAN, POSTUR, EKSPRESI,
    EKSPRESI_KELOMPOK, EKSPRESI_ALIAS, AKSEN, AKSEN_ALIAS, AKSEN_EKSPRESI,
    normalisasiEkspresi, normalisasiAksen,
    KATALOG, PROPERTI, PROPERTI_GESTURE, WAJAH, WAJAH_DASAR, parameterWajah,
    bentukMulutBicara,
    hashDeterministik, variasiKarakter, EASING, easing, durasiGesture,
    FASE_URUTAN, faseGesture, titikArcTangan, ikTanganNatural, ccdIkTangan,
    rangkaianAmbil, geserBeratBadan, idleKontekstual, EMOSI_TUBUH,
    emosiBahasaTubuh, koordinasiTatap, PRESET_KUALITAS, presetKualitas,
    lapisanGerak, poseDariLapisan, blendPose, buatPencampurGerak,
    MAKSUD, terjemahMaksud };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.Gesture;
})(typeof window !== 'undefined' ? window : globalThis);
