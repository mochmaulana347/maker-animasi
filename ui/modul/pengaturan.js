/*
 * Pengaturan — registry pengaturan terpusat Maker Animasi Kampung (v2.0).
 * Satu sumber default resmi untuk panel Simple/Advanced/Developer.
 * UMD: jalan di browser (window.Pengaturan) dan Node (uji).
 *
 * Prinsip:
 * - Hanya pengaturan yang runtime-nya SUDAH ada di app (panel index.html /
 *   app.js). Preset Simple (kualitas animasi/visual, prioritas performa)
 *   bukan fitur palsu: ia menerapkan nilai ke pengaturan teknis yang ada.
 * - Kunci API ElevenLabs TIDAK PERNAH masuk modul ini: tidak ada di
 *   registry, atur() menolak id tak dikenal, migrasi membuang kunci
 *   berbau kredensial, reset tidak menyentuh storage lain (naskah/aset/
 *   kunci ElevenLabs aman).
 * - Default = nilai awal panel ui/index.html persis (diuji otomatis oleh
 *   scripts/uji-pengaturan.js yang membaca index.html).
 */
(function (global) {
  'use strict';

  const VERSI_PENGATURAN = 2;
  const KUNCI_STORAGE = 'maker.pengaturan.v2';
  const KATEGORI = ['kamera', 'animasi', 'audio', 'visual', 'performa', 'fisika'];

  // kebutuhan: 'langsung' | 'reload' (dunia/naskah dibangun ulang) |
  //            'restart' | 'unsupported'
  // tingkat:   'simple' | 'advanced' | 'developer'
  // el: id elemen panel saat ini (untuk integrasi koordinator), bila ada.
  function P(id, kategori, nama, deskripsi, tipe, def, o) {
    o = o || {};
    return { id, kategori, nama, deskripsi, tipe, default: def,
      pilihan: o.pilihan || null,
      min: o.min !== undefined ? o.min : null,
      max: o.max !== undefined ? o.max : null,
      step: o.step !== undefined ? o.step : null,
      dampak: o.dampak || '',
      kataKunci: o.kataKunci || [],
      tingkat: o.tingkat || 'advanced',
      kebutuhan: o.kebutuhan || 'langsung',
      el: o.el || null };
  }
  const pil = arr => arr.map(([nilai, label]) => ({ nilai, label }));
  const rentang = (min, max, step) => ({ min, max, step });

  const REGISTRY = [
    // ---------- visual: format & dunia ----------
    P('rasio', 'visual', 'Rasio video', 'Bentuk video: tegak untuk TikTok/Reels, lebar untuk YouTube, atau kotak.',
      'pilihan', '9:16', { el: 'rasio', kebutuhan: 'reload',
        pilihan: pil([['9:16', '9:16 (tegak)'], ['16:9', '16:9 (lebar)'], ['1:1', '1:1 (kotak)']]),
        dampak: 'Mengubah ukuran kanvas dan komposisi kamera.',
        kataKunci: ['rasio', 'format', 'tiktok', 'reels', 'youtube', 'tegak', 'lebar', 'ukuran video'] }),
    P('resolusi', 'visual', 'Resolusi', 'Ketajaman gambar hasil render. 720p lebih cepat, 1080p lebih tajam.',
      'pilihan', 720, { el: 'resolusi', kebutuhan: 'reload',
        pilihan: pil([[720, '720p (cepat)'], [1080, '1080p (tajam)']]),
        dampak: '1080p lebih berat saat render, hasil lebih tajam.',
        kataKunci: ['resolusi', '720', '1080', 'tajam', 'kualitas gambar', 'hd'] }),
    P('bayangan', 'visual', 'Bayangan', 'Ketajaman bayangan karakter dan bangunan.',
      'pilihan', 2048, { el: 'bayangan',
        pilihan: pil([[0, 'Mati (paling cepat)'], [1024, 'Sedang'], [2048, 'Tajam'], [4096, 'Sangat tajam']]),
        dampak: 'Makin tajam makin berat; mati paling ringan untuk laptop lama.',
        kataKunci: ['bayangan', 'shadow', 'cahaya', 'kualitas', 'performa'] }),
    P('panggung', 'visual', 'Panggung', 'Lokasi adegan: jalan kampung, pos ronda, warung, dalam rumah, mushola, bengkel, minimarket, lapangan, puskesmas, atau balai desa.',
      'pilihan', 'jalan-kampung', { el: 'panggung', kebutuhan: 'reload',
        pilihan: pil([['jalan-kampung', '🛣️ Jalan Kampung + Gang'], ['pos-ronda', '🛖 Pos Ronda'],
          ['warung-kopi', '☕ Warung Kopi Bu Sari'], ['dalam-rumah', '🏠 Dalam Rumah'],
          ['mushola', '🕌 Mushola Al-Ikhlas'], ['bengkel', '🔧 Bengkel Tambal Ban'],
          ['minimarket', '🏪 Minimarket Berkah'], ['lapangan', '⚽ Lapangan Desa'],
          ['puskesmas', '🏥 Puskesmas'], ['balai-desa', '🏛️ Balai Desa']]),
        dampak: 'Membangun ulang dunia; posisi pemeran mengikuti naskah.',
        kataKunci: ['panggung', 'lokasi', 'tempat', 'kampung', 'warung', 'ronda', 'rumah', 'mushola', 'bengkel', 'tambal ban', 'minimarket', 'lapangan', 'bola', 'puskesmas', 'balai desa', 'pendopo', 'dunia'] }),
    P('waktu', 'visual', 'Waktu hari', 'Suasana cahaya: siang, sore, atau malam.',
      'pilihan', 'siang', { el: 'waktuHari', kebutuhan: 'reload',
        pilihan: pil([['siang', '☀️ Siang'], ['sore', '🌇 Sore'], ['malam', '🌙 Malam']]),
        dampak: 'Mengubah cahaya, langit, dan lampu panggung.',
        kataKunci: ['waktu', 'siang', 'sore', 'malam', 'cahaya', 'suasana'] }),
    P('cuaca', 'visual', 'Cuaca', 'Cuaca di panggung: cerah, hujan, atau salju.',
      'pilihan', 'cerah', { el: 'cuaca', kebutuhan: 'reload',
        pilihan: pil([['cerah', 'Cerah'], ['hujan', '🌧️ Hujan'], ['salju', '❄️ Salju']]),
        dampak: 'Hujan/salju menambah partikel dan suara lingkungan.',
        kataKunci: ['cuaca', 'hujan', 'salju', 'cerah', 'basah', 'dingin'] }),
    P('figuran', 'visual', 'Figuran warga', 'Warga latar yang menghidupkan panggung.',
      'centang', true, { el: 'figuranOn', kebutuhan: 'reload',
        dampak: 'Mati membuat panggung lebih sepi tapi lebih ringan.',
        kataKunci: ['figuran', 'warga', 'latar', 'ramai', 'orang'] }),
    P('gayaKarakter', 'visual', 'Gaya karakter', 'Bentuk pemeran: blok berskin lokal, stickman, atau kartun 2D modular (SVG).',
      'pilihan', 'blok', { el: 'gaya', kebutuhan: 'reload',
        pilihan: pil([['blok', '🧱 Blok (skin lokal)'], ['stickman', '🕴️ Stickman'], ['2d', '🎨 Kartun 2D modular']]),
        dampak: 'Membangun ulang semua pemeran.',
        kataKunci: ['karakter', 'gaya', 'blok', 'stickman', 'skin', 'pemeran'] }),
    P('kualitasVisual', 'visual', 'Kualitas Visual',
      'Satu pilihan untuk semua efek gambar: Rendah ringan untuk laptop lama, Tinggi paling sinematik.',
      'pilihan', 'medium', { tingkat: 'simple',
        pilihan: pil([['low', 'Rendah (ringan)'], ['medium', 'Sedang (seimbang)'], ['high', 'Tinggi (sinematik)']]),
        dampak: 'Menerapkan bayangan + efek cinematic sekaligus (lihat pemetaan Simple).',
        kataKunci: ['kualitas', 'visual', 'gambar', 'efek', 'sinematik', 'ringan', 'berat'] }),
    P('presetCinematic', 'visual', 'Preset gaya cinematic', 'Paket suasana film siap pakai.',
      'pilihan', 'drama', { el: 'presetCinematic',
        pilihan: pil([['drama', '🎞️ Film drama'], ['pagi', '🌅 Pagi hangat'], ['sedih', '🌧️ Malam sedih'],
          ['tegang', '😨 Tegang'], ['bersih', '🧼 Bersih (tanpa efek)']]),
        dampak: 'Mengisi slider cinematic di bawahnya sekaligus.',
        kataKunci: ['cinematic', 'preset', 'gaya', 'film', 'drama', 'mood', 'suasana'] }),
    P('cineMood', 'visual', 'Mood warna', 'Pewarnaan gambar (color grading). Otomatis mengikuti naskah/waktu.',
      'pilihan', 'otomatis', { el: 'cineMood',
        pilihan: pil([['otomatis', 'Otomatis (naskah/waktu)'], ['hangat', 'Hangat'], ['dingin', 'Dingin'],
          ['sedih', 'Sedih'], ['tegang', 'Tegang'], ['pagi', 'Pagi'], ['malam', 'Malam'], ['netral', 'Netral']]),
        dampak: 'Mengubah rasa warna seluruh frame.',
        kataKunci: ['mood', 'warna', 'grading', 'hangat', 'dingin', 'sedih', 'cinematic'] }),
    P('cineTotal', 'visual', 'Intensitas cinematic', 'Kekuatan keseluruhan efek cinematic. 0 = bersih tanpa efek.',
      'rentang', 1, { el: 'cineTotal', ...rentang(0, 1.5, 0.05),
        dampak: 'Pengali semua efek cinematic; menurunkan meringankan render.',
        kataKunci: ['cinematic', 'intensitas', 'efek', 'film', 'kualitas'] }),
    P('cineDof', 'visual', 'Depth of field', 'Latar buram seperti kamera film saat fokus ke pemeran.',
      'rentang', 0.25, { el: 'cineDof', ...rentang(0, 1, 0.05),
        dampak: 'Makin tinggi latar makin buram; sedikit lebih berat.',
        kataKunci: ['dof', 'depth of field', 'buram', 'bokeh', 'fokus', 'cinematic'] }),
    P('cineGrain', 'visual', 'Film grain', 'Butiran halus seperti film analog.',
      'rentang', 0.18, { el: 'cineGrain', ...rentang(0, 1, 0.05),
        dampak: 'Menambah tekstur film; 0 = gambar bersih digital.',
        kataKunci: ['grain', 'butiran', 'film', 'analog', 'cinematic'] }),
    P('cineBlur', 'visual', 'Motion blur', 'Gerakan cepat tampak sedikit kabur, terasa lebih sinematik.',
      'rentang', 0.12, { el: 'cineBlur', ...rentang(0, 1, 0.05),
        dampak: 'Menghaluskan gerakan cepat; terlalu tinggi terasa pusing.',
        kataKunci: ['blur', 'motion blur', 'gerakan', 'kabur', 'cinematic'] }),
    P('cinePartikel', 'visual', 'Partikel atmosfer', 'Debu melayang di udara yang menangkap cahaya.',
      'rentang', 0.35, { el: 'cinePartikel', ...rentang(0, 1, 0.05),
        dampak: 'Menambah kedalaman suasana.',
        kataKunci: ['partikel', 'debu', 'atmosfer', 'udara', 'cinematic'] }),
    P('cineCahaya', 'visual', 'Intensitas cahaya', 'Terang keseluruhan gambar.',
      'rentang', 1, { el: 'cineCahaya', ...rentang(0.5, 1.5, 0.05),
        dampak: 'Menaikkan/menurunkan exposure seperti kamera sungguhan.',
        kataKunci: ['cahaya', 'terang', 'gelap', 'exposure', 'cinematic'] }),
    P('cineVolumetrik', 'visual', 'Cahaya volumetrik + debu', 'Sinar cahaya masuk dari celah/jendela beserta debunya.',
      'rentang', 0.5, { el: 'cineVolumetrik', ...rentang(0, 1, 0.05),
        dampak: 'Efek sinar dramatis; menurunkan meringankan render.',
        kataKunci: ['volumetrik', 'sinar', 'cahaya', 'jendela', 'debu', 'cinematic'] }),
    P('cineKabut', 'visual', 'Kabut / haze', 'Kabut tipis yang melembutkan kejauhan.',
      'rentang', 0.5, { el: 'cineKabut', ...rentang(0, 1, 0.05),
        dampak: 'Menambah kedalaman dan rasa dingin/sedih.',
        kataKunci: ['kabut', 'haze', 'jauh', 'cinematic', 'hujan'] }),
    P('cineAngin', 'visual', 'Angin (partikel)', 'Kekuatan angin yang menggerakkan partikel/debu.',
      'rentang', 0.4, { el: 'cineAngin', ...rentang(0, 1, 0.05),
        dampak: 'Partikel bergerak lebih kencang searah angin.',
        kataKunci: ['angin', 'partikel', 'debu', 'bergerak', 'cinematic'] }),
    P('subtitleOn', 'visual', 'Subtitle & dialog', 'Tampilkan teks subtitle dan dialog di video.',
      'centang', true, { el: 'subtitleOn',
        dampak: 'Mati = video tanpa teks sama sekali.',
        kataKunci: ['subtitle', 'teks', 'dialog', 'caption', 'tulisan'] }),
    P('ukuranTeks', 'visual', 'Ukuran teks', 'Besar huruf subtitle/dialog.',
      'rentang', 1, { el: 'ukuranTeks', ...rentang(0.7, 1.6, 0.1),
        dampak: 'Huruf lebih besar lebih mudah dibaca di layar HP.',
        kataKunci: ['teks', 'huruf', 'subtitle', 'ukuran', 'caption'] }),

    // ---------- kamera ----------
    P('autoKamera', 'kamera', 'Auto Camera',
      'Kamera pintar memilih shot dan mengoreksi komposisi sendiri (wajah terlihat, tidak menembus objek).',
      'centang', true, { tingkat: 'simple',
        dampak: 'Mati = kamera persis seperti tertulis di naskah, tanpa koreksi.',
        kataKunci: ['kamera', 'auto', 'otomatis', 'shot', 'komposisi', 'pintar'] }),
    P('prioritasWajah', 'kamera', 'Prioritas wajah',
      'Saat bicara/emosional, kamera mengutamakan wajah pemeran terlihat dari depan/samping.',
      'centang', true, { tingkat: 'simple',
        dampak: 'Mati = kamera boleh mengambil dari belakang walau sedang dialog.',
        kataKunci: ['kamera', 'wajah', 'muka', 'dialog', 'close-up', 'ekspresi'] }),
    P('hindariPenghalang', 'kamera', 'Hindari penghalang',
      'Kamera bergeser sendiri bila pandangan tertutup pohon/tembok/bangunan.',
      'centang', true, { tingkat: 'simple',
        dampak: 'Mati = kamera bisa tertutup objek seperti posisi naskah apa adanya.',
        kataKunci: ['kamera', 'penghalang', 'tembok', 'pohon', 'tertutup', 'halangan'] }),
    P('kecKamera', 'kamera', 'Kecepatan gerakan kamera', 'Seberapa cepat kamera bergerak (dolly, pan, zoom) dalam satu adegan.',
      'rentang', 1, { el: 'kecKamera', ...rentang(0.3, 2, 0.1),
        dampak: 'Di bawah 1 terasa tenang; di atas 1 terasa buru-buru.',
        kataKunci: ['kamera', 'kecepatan', 'gerakan', 'dolly', 'pan', 'zoom'] }),
    P('cineHandheld', 'kamera', 'Handheld halus', 'Goyangan sangat kecil seperti kamera dipegang operator.',
      'rentang', 0.25, { el: 'cineHandheld', ...rentang(0, 1, 0.05),
        dampak: '0 = kamera tripod diam total; tinggi = terasa dokumenter/tegang.',
        kataKunci: ['handheld', 'goyang', 'kamera', 'tangan', 'operator', 'cinematic'] }),
    P('vizKamera', 'kamera', 'Debug kamera', 'Tampilkan posisi, target, raycast, dan skor komposisi kamera.',
      'centang', false, { el: 'vizKamera', tingkat: 'developer',
        dampak: 'Hanya untuk pemeriksaan; jangan render dengan ini menyala.',
        kataKunci: ['debug', 'kamera', 'viz', 'komposisi', 'raycast'] }),

    // ---------- animasi ----------
    P('kualitasAnimasi', 'animasi', 'Kualitas Animasi',
      'Pratinjau ringan untuk cek cepat, Standar seimbang, Cinematic paling halus dan ekspresif.',
      'pilihan', 'standard', { tingkat: 'simple',
        pilihan: pil([['preview', 'Preview (ringan)'], ['standard', 'Standard (seimbang)'],
          ['cinematic', 'Cinematic (halus)']]),
        dampak: 'Menerapkan kehalusan gerakan, kurva, wajah, dan fisik sekaligus (lihat pemetaan Simple).',
        kataKunci: ['kualitas', 'animasi', 'gerakan', 'halus', 'preview', 'cinematic', 'tangan', 'gesture'] }),
    P('cineGerak', 'animasi', 'Intensitas gerakan', 'Besar-kecilnya gerakan badan dan tangan (gesture) pemeran.',
      'rentang', 1, { el: 'cineGerak', ...rentang(0.3, 1.4, 0.05),
        dampak: 'Tinggi = gerakan tangan/badan lebih lebay; rendah = lebih kalem.',
        kataKunci: ['gerakan', 'tangan', 'gesture', 'badan', 'intensitas', 'animasi'] }),
    P('cineHalus', 'animasi', 'Kehalusan animasi', 'Seberapa lembut pose berpindah dari satu gerakan ke gerakan lain.',
      'rentang', 1, { el: 'cineHalus', ...rentang(0.4, 1.6, 0.05),
        dampak: 'Tinggi terasa melayang halus; rendah terasa patah-patah.',
        kataKunci: ['halus', 'animasi', 'gerakan', 'blend', 'lembut'] }),
    P('kurvaAwal', 'animasi', 'Kurva akselerasi', 'Cara gerakan & kamera mulai: pelan dulu atau langsung jalan.',
      'rentang', 0.35, { el: 'kurvaAwal', ...rentang(0, 1, 0.05),
        dampak: 'Mengubah rasa start setiap gerakan.',
        kataKunci: ['kurva', 'akselerasi', 'gerakan', 'mulai', 'easing', 'kamera'] }),
    P('kurvaAkhir', 'animasi', 'Kurva deselerasi', 'Cara gerakan & kamera berhenti: meluncur pelan atau berhenti tegas.',
      'rentang', 0.65, { el: 'kurvaAkhir', ...rentang(0, 1, 0.05),
        dampak: 'Mengubah rasa berhenti setiap gerakan.',
        kataKunci: ['kurva', 'deselerasi', 'gerakan', 'berhenti', 'easing', 'kamera'] }),
    P('intensitasWajah', 'animasi', 'Intensitas wajah', 'Kekuatan ekspresi wajah (senyum, sedih, kaget, dll).',
      'rentang', 1, { el: 'intensitasWajah', ...rentang(0, 1, 0.05),
        dampak: '0 = wajah datar; 1 = ekspresi penuh.',
        kataKunci: ['wajah', 'ekspresi', 'muka', 'senyum', 'sedih', 'animasi'] }),

    // ---------- audio ----------
    P('volMaster', 'audio', 'Volume keseluruhan', 'Volume utama semua suara.',
      'rentang', 0.9, { el: 'volMaster', tingkat: 'simple', ...rentang(0, 1, 0.05),
        dampak: 'Pengali terakhir musik, dialog, efek, dan lingkungan.',
        kataKunci: ['suara', 'volume', 'master', 'keseluruhan', 'keras', 'pelan'] }),
    P('musik', 'audio', 'Musik latar', 'Jenis musik pengiring adegan.',
      'pilihan', 'ceria', { el: 'musik',
        pilihan: pil([['ceria', 'Ceria'], ['tenang', 'Tenang'], ['malam', 'Malam'],
          ['sedih', '😢 Sedih'], ['tanpa', 'Tanpa musik']]),
        dampak: 'Tanpa musik = hanya dialog, efek, dan suara lingkungan.',
        kataKunci: ['musik', 'suara', 'lagu', 'latar', 'mood'] }),
    P('volMusik', 'audio', 'Volume musik', 'Keras-pelannya musik latar.',
      'rentang', 0.5, { el: 'volMusik', tingkat: 'simple', ...rentang(0, 1, 0.05),
        dampak: 'Musik otomatis mengecil saat ada dialog.',
        kataKunci: ['musik', 'volume', 'suara', 'lagu'] }),
    P('narasiOn', 'audio', 'Narasi dibacakan', 'Bacakan narasi naskah dengan suara AI perangkat.',
      'centang', true, { el: 'narasiOn',
        dampak: 'Mati = narasi hanya tampil sebagai subtitle.',
        kataKunci: ['narasi', 'suara', 'baca', 'tts', 'dialog'] }),
    P('volNarasi', 'audio', 'Volume narasi & dialog', 'Keras-pelannya suara narasi dan dialog ElevenLabs.',
      'rentang', 1, { el: 'volNarasi', ...rentang(0, 1, 0.05),
        dampak: 'Dialog adalah suara terpenting; biasanya paling keras.',
        kataKunci: ['narasi', 'dialog', 'volume', 'suara', 'elevenlabs'] }),
    P('volSfx', 'audio', 'Volume efek suara', 'Langkah kaki, pintu, kentongan, dan suara objek.',
      'rentang', 0.8, { el: 'volSfx', tingkat: 'simple', ...rentang(0, 1, 0.05),
        dampak: 'Efek membuat adegan terasa hidup dan nyata.',
        kataKunci: ['efek', 'sfx', 'suara', 'langkah', 'objek', 'kentongan'] }),
    P('volAmbience', 'audio', 'Volume suara lingkungan', 'Suara latar tempat: angin, hujan, suasana kampung/warung.',
      'rentang', 0.6, { el: 'volAmbience', tingkat: 'simple', ...rentang(0, 1, 0.05),
        dampak: 'Lingkungan memberi rasa tempat tanpa mengganggu dialog.',
        kataKunci: ['lingkungan', 'ambience', 'suara', 'hujan', 'angin', 'latar'] }),
    P('elAktif', 'audio', 'Suara dialog ElevenLabs', 'Pakai suara dialog hasil generate ElevenLabs bila tersedia.',
      'centang', true, { el: 'elAktif',
        dampak: 'Mati = dialog hanya subtitle (+ narasi perangkat). Kunci API tidak diatur di sini.',
        kataKunci: ['elevenlabs', 'dialog', 'suara', 'ai', 'tts'] }),
    P('elModel', 'audio', 'Model ElevenLabs', 'Model suara ElevenLabs untuk generate dialog.',
      'pilihan', 'eleven_multilingual_v2', { el: 'elModel',
        pilihan: pil([['eleven_multilingual_v2', 'Multilingual v2 (paling natural, Indonesia)'],
          ['eleven_flash_v2_5', 'Flash v2.5 (cepat, hemat kuota)'],
          ['eleven_turbo_v2_5', 'Turbo v2.5 (seimbang)']]),
        dampak: 'Ganti model = dialog perlu di-generate ulang (cache per model).',
        kataKunci: ['elevenlabs', 'model', 'suara', 'dialog', 'kuota'] }),

    // ---------- performa ----------
    P('fps', 'performa', 'FPS', 'Frame per detik video hasil render.',
      'pilihan', 30, { el: 'fps',
        pilihan: pil([[24, '24 (film)'], [30, '30 (standar)'], [60, '60 (sangat halus)']]),
        dampak: '60 FPS render dua kali lebih lama dari 30 FPS.',
        kataKunci: ['fps', 'frame', 'halus', 'render', 'performa', 'kualitas'] }),
    P('prioritasPerforma', 'performa', 'Prioritas Performa',
      'Prioritas FPS ringan dan cepat, Seimbang untuk pemakaian harian, Prioritas Kualitas untuk hasil akhir terbaik.',
      'pilihan', 'seimbang', { tingkat: 'simple',
        pilihan: pil([['fps', 'Prioritas FPS (ringan)'], ['seimbang', 'Seimbang'],
          ['kualitas', 'Prioritas Kualitas']]),
        dampak: 'Menerapkan resolusi, FPS, bayangan, efek, dan mode render sekaligus (lihat pemetaan Simple).',
        kataKunci: ['performa', 'fps', 'kualitas', 'ringan', 'cepat', 'laptop', 'render'] }),
    P('modeRender', 'performa', 'Mode render', 'Kualitas: frame demi frame + ffmpeg. Cepat: rekam langsung.',
      'pilihan', 'kualitas', { el: 'modeRender',
        pilihan: pil([['kualitas', 'Kualitas (frame demi frame + ffmpeg)'],
          ['cepat', 'Cepat (rekam langsung)']]),
        dampak: 'Mode Kualitas memakai ffmpeg bawaan Maker (sudah ikut terpasang); Cepat hasilnya tergantung perangkat.',
        kataKunci: ['render', 'mode', 'mp4', 'ffmpeg', 'cepat', 'kualitas'] }),
    P('presetRender', 'performa', 'Preset render',
      'Cepat menukar sedikit ketajaman demi kecepatan; Seimbang sama seperti bawaan lama; Tajam JPEG paling bersih.',
      'pilihan', 'seimbang', {
        pilihan: pil([['cepat', 'Cepat'], ['seimbang', 'Seimbang (bawaan)'],
          ['tajam', 'Tajam']]),
        dampak: 'Hanya Mode Kualitas: kualitas JPEG frame, frekuensi bayangan, grain/motion blur.',
        kataKunci: ['render', 'preset', 'cepat', 'seimbang', 'tajam', 'jpeg', 'performa'] }),
    P('folderHasil', 'performa', 'Folder hasil', 'Folder tujuan video hasil render. Kosong = Video/MakerAnimasi.',
      'teks', '', { el: 'folderHasil',
        dampak: 'Hanya memengaruhi tempat file MP4 disimpan.',
        kataKunci: ['folder', 'hasil', 'simpan', 'output', 'mp4', 'render'] }),

    // ---------- fisika ----------
    P('fisikOn', 'fisika', 'Fisik realistis', 'IK kaki menapak, collision antar badan/objek, dan state machine gerakan.',
      'centang', true, { el: 'fisikOn',
        dampak: 'Mati lebih ringan tapi kaki bisa melayang/tembus dan badan bertumpuk.',
        kataKunci: ['fisik', 'collision', 'kaki', 'ik', 'realistis', 'tabrak'] }),
    P('kecepatanQC', 'fisika', 'Kecepatan QC', 'Kecepatan putar pratinjau untuk memeriksa animasi.',
      'pilihan', 1, { el: 'kecepatanQC',
        pilihan: pil([[0.25, '0.25x'], [0.5, '0.5x'], [1, '1x'], [2, '2x']]),
        dampak: 'Hanya pratinjau; tidak mengubah hasil render.',
        kataKunci: ['qc', 'kecepatan', 'pratinjau', 'lambat', 'cek'] }),
    P('vizCollider', 'fisika', 'Visualisasi collider', 'Tampilkan kotak tabrakan badan dan lingkungan.',
      'centang', false, { el: 'vizCollider', tingkat: 'developer',
        dampak: 'Hanya pemeriksaan; jangan render dengan ini menyala.',
        kataKunci: ['debug', 'collider', 'viz', 'tabrak', 'fisik'] }),
    P('vizKontak', 'fisika', 'Kontak kaki', 'Tampilkan kontak kaki (hijau = menapak/stance).',
      'centang', false, { el: 'vizKontak', tingkat: 'developer',
        dampak: 'Hanya pemeriksaan foot sliding/melayang.',
        kataKunci: ['debug', 'kontak', 'kaki', 'viz', 'fisik'] }),
    P('vizCG', 'fisika', 'Pusat gravitasi', 'Tampilkan pusat gravitasi tiap pemeran.',
      'centang', false, { el: 'vizCG', tingkat: 'developer',
        dampak: 'Hanya pemeriksaan keseimbangan pose.',
        kataKunci: ['debug', 'gravitasi', 'cg', 'viz', 'fisik'] }),
    P('vizJejak', 'fisika', 'Jejak root', 'Tampilkan jejak jalur gerak badan pemeran.',
      'centang', false, { el: 'vizJejak', tingkat: 'developer',
        dampak: 'Hanya pemeriksaan teleport/lompat posisi.',
        kataKunci: ['debug', 'jejak', 'root', 'viz', 'fisik'] }),
    P('vizSendi', 'fisika', 'Sendi melanggar batas', 'Tandai sendi yang menekuk melebihi batas wajar.',
      'centang', false, { el: 'vizSendi', tingkat: 'developer',
        dampak: 'Hanya pemeriksaan pose mustahil.',
        kataKunci: ['debug', 'sendi', 'viz', 'fisik', 'pose'] }),
    P('vizJalur', 'fisika', 'Debug pathfinding', 'Jalur hijau, tujuan biru, unreachable/tabrak merah.',
      'centang', false, { el: 'vizJalur', tingkat: 'developer',
        dampak: 'Hanya pemeriksaan rute jalan pemeran.',
        kataKunci: ['debug', 'pathfinding', 'jalur', 'rute', 'viz', 'fisik'] }),
  ];

  const PER_ID = new Map(REGISTRY.map(r => [r.id, r]));

  /*
   * Simple Mode: kelompok yang ditampilkan ke pengguna awam.
   * - jenis 'pilihan': satu pilihan menerapkan beberapa pengaturan teknis.
   * - jenis 'kontrol': kontrol langsung (centang/rentang) pengaturan teknis.
   * Nilai 'standard'/'medium'/'seimbang' = persis default panel saat ini.
   */
  const GRUP_SIMPLE = [
    { id: 'kualitasAnimasi', nama: 'Kualitas Animasi', jenis: 'pilihan', pengaturan: 'kualitasAnimasi',
      deskripsi: 'Seberapa halus dan ekspresif gerakan pemeran.',
      pilihan: [
        { id: 'preview', label: 'Preview', deskripsi: 'Ringan untuk cek cepat; fisik dimatikan, gerakan lebih kalem.',
          terapkan: { cineGerak: 0.8, cineHalus: 0.7, kurvaAwal: 0.35, kurvaAkhir: 0.65,
            intensitasWajah: 0.7, fisikOn: false } },
        { id: 'standard', label: 'Standard', deskripsi: 'Seimbang, sama seperti bawaan aplikasi.',
          terapkan: { cineGerak: 1, cineHalus: 1, kurvaAwal: 0.35, kurvaAkhir: 0.65,
            intensitasWajah: 1, fisikOn: true } },
        { id: 'cinematic', label: 'Cinematic', deskripsi: 'Gerakan paling halus, kamera lebih tenang, ekspresi penuh.',
          terapkan: { cineGerak: 1.15, cineHalus: 1.35, kurvaAwal: 0.25, kurvaAkhir: 0.75,
            intensitasWajah: 1, fisikOn: true, kecKamera: 0.8 } },
      ] },
    { id: 'kualitasVisual', nama: 'Kualitas Visual', jenis: 'pilihan', pengaturan: 'kualitasVisual',
      deskripsi: 'Seberapa sinematik gambarnya dibanding ringannya di laptop.',
      pilihan: [
        { id: 'low', label: 'Rendah', deskripsi: 'Tanpa bayangan dan efek berat; paling ringan untuk laptop lama.',
          terapkan: { bayangan: 0, cineTotal: 0.5, cineDof: 0, cineGrain: 0, cineBlur: 0,
            cinePartikel: 0.1, cineVolumetrik: 0, cineKabut: 0.25 } },
        { id: 'medium', label: 'Sedang', deskripsi: 'Seimbang, sama seperti bawaan aplikasi.',
          terapkan: { bayangan: 2048, cineTotal: 1, cineDof: 0.25, cineGrain: 0.18, cineBlur: 0.12,
            cinePartikel: 0.35, cineVolumetrik: 0.5, cineKabut: 0.5 } },
        { id: 'high', label: 'Tinggi', deskripsi: 'Bayangan sangat tajam, efek cinematic lebih kuat.',
          terapkan: { bayangan: 4096, cineTotal: 1.15, cineDof: 0.35, cineGrain: 0.22, cineBlur: 0.18,
            cinePartikel: 0.55, cineVolumetrik: 0.75, cineKabut: 0.6, cineCahaya: 1.05 } },
      ] },
    { id: 'kamera', nama: 'Kamera', jenis: 'kontrol',
      deskripsi: 'Kamera pintar yang menjaga wajah terlihat dan tidak tertutup objek.',
      kontrol: ['autoKamera', 'prioritasWajah', 'hindariPenghalang'] },
    { id: 'suara', nama: 'Suara', jenis: 'kontrol',
      deskripsi: 'Volume keseluruhan, musik, efek, dan suara lingkungan.',
      kontrol: ['volMaster', 'volMusik', 'volSfx', 'volAmbience'] },
    { id: 'performa', nama: 'Performa', jenis: 'pilihan', pengaturan: 'prioritasPerforma',
      deskripsi: 'Tukar-menukar kecepatan laptop dengan ketajaman hasil akhir.',
      pilihan: [
        { id: 'fps', label: 'Prioritas FPS', deskripsi: 'Paling ringan dan cepat; cocok saat menyusun adegan.',
          terapkan: { resolusi: 720, fps: 30, bayangan: 1024, cineTotal: 0.6, modeRender: 'cepat' } },
        { id: 'seimbang', label: 'Seimbang', deskripsi: 'Sama seperti bawaan aplikasi.',
          terapkan: { resolusi: 720, fps: 30, bayangan: 2048, cineTotal: 1, modeRender: 'kualitas' } },
        { id: 'kualitas', label: 'Prioritas Kualitas', deskripsi: '1080p, bayangan sangat tajam; render paling lama.',
          terapkan: { resolusi: 1080, fps: 30, bayangan: 4096, cineTotal: 1.15, modeRender: 'kualitas' } },
      ] },
  ];

  const jepit = (v, a, b) => Math.max(a, Math.min(b, v));
  const BERBAU_KREDENSIAL = /kunci|api[-_ ]?key|token|secret|password|sandi/i;

  // Validasi + normalisasi satu nilai. Hasil: {ok, nilai, dijepit?} —
  // tipe salah / pilihan tak dikenal -> ok:false (pemanggil pakai default).
  function normalisasi(reg, nilai) {
    if (reg.tipe === 'centang')
      return typeof nilai === 'boolean' ? { ok: true, nilai } : { ok: false };
    if (reg.tipe === 'teks')
      return typeof nilai === 'string'
        ? { ok: true, nilai: nilai.trim().slice(0, 512) } : { ok: false };
    if (reg.tipe === 'pilihan') {
      const cocok = reg.pilihan.find(p => p.nilai === nilai ||
        String(p.nilai) === String(nilai));
      return cocok ? { ok: true, nilai: cocok.nilai } : { ok: false };
    }
    if (reg.tipe === 'rentang') {
      const n = typeof nilai === 'string' && nilai.trim() !== '' ? +nilai : nilai;
      if (typeof n !== 'number' || !Number.isFinite(n)) return { ok: false };
      // default panel ada yang di luar grid step (grain 0.18, blur 0.12
      // dengan step 0.05): nilai persis default tidak boleh digeser snap.
      if (n === reg.default) return { ok: true, nilai: n };
      let v = jepit(n, reg.min, reg.max);
      if (reg.step) v = reg.min + Math.round((v - reg.min) / reg.step) * reg.step;
      v = Math.round(jepit(v, reg.min, reg.max) * 1e6) / 1e6;
      return { ok: true, nilai: v, dijepit: v !== n };
    }
    return { ok: false };
  }

  function storageBawaan() {
    try {
      if (typeof localStorage !== 'undefined') return localStorage;
    } catch (e) { /* localStorage bisa ditolak; pakai memori */ }
    const m = new Map();
    return { getItem: k => (m.has(k) ? m.get(k) : null),
      setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
  }

  function buatPengaturan(opsi) {
    opsi = opsi || {};
    const storage = opsi.storage || storageBawaan();
    const nilaiMap = {};
    for (const r of REGISTRY) nilaiMap[r.id] = r.default;
    const pendengar = new Set();

    function kabari(perubahan, sumber) {
      if (!perubahan.length) return;
      const paket = { perubahan, sumber, nilai: semua() };
      for (const fn of [...pendengar]) {
        try { fn(paket); } catch (e) { /* pendengar rusak tidak boleh menggagalkan */ }
      }
    }
    function semua() { return { ...nilaiMap }; }
    function daftar() {
      return REGISTRY.map(r => ({ ...r, nilai: nilaiMap[r.id], status: status(r.id) }));
    }
    function nilai(id) { return PER_ID.has(id) ? nilaiMap[id] : undefined; }
    function status(id) {
      const r = PER_ID.get(id);
      return r && nilaiMap[id] === r.default ? 'default' : 'custom';
    }

    // Terapkan sekumpulan {id:nilai} sekaligus; kembalikan daftar berubah.
    function terapkanBanyak(peta, sumber) {
      const berubah = [];
      let perluReload = false;
      for (const [id, v] of Object.entries(peta)) {
        const reg = PER_ID.get(id);
        if (!reg) continue;
        const n = normalisasi(reg, v);
        if (!n.ok || nilaiMap[id] === n.nilai) continue;
        const lama = nilaiMap[id];
        nilaiMap[id] = n.nilai;
        berubah.push({ id, lama, baru: n.nilai });
        if (reg.kebutuhan === 'reload' || reg.kebutuhan === 'restart') perluReload = true;
      }
      if (berubah.length) { simpan(); kabari(berubah, sumber); }
      return { berubah, perluReload };
    }

    function atur(id, v) {
      const reg = PER_ID.get(id);
      if (!reg) return { ok: false, berubah: false, perluReload: false,
        alasan: 'pengaturan tidak dikenal: ' + id };
      const n = normalisasi(reg, v);
      if (!n.ok) return { ok: false, berubah: false, perluReload: false,
        alasan: 'nilai tidak sah untuk ' + id };
      const { berubah, perluReload } = terapkanBanyak({ [id]: n.nilai }, 'atur');
      return { ok: true, berubah: berubah.length > 0, perluReload,
        nilai: nilaiMap[id], dijepit: !!n.dijepit };
    }

    // grup: id GRUP_SIMPLE. pilihan: id pilihan (jenis pilihan) atau
    // objek {idPengaturan:nilai} (jenis kontrol, mis. kamera/suara).
    function terapkanPresetSimple(grupId, pilihan) {
      const grup = GRUP_SIMPLE.find(g => g.id === grupId);
      if (!grup) return { ok: false, berubah: [], perluReload: false,
        alasan: 'grup simple tidak dikenal: ' + grupId };
      if (grup.jenis === 'kontrol') {
        if (!pilihan || typeof pilihan !== 'object')
          return { ok: false, berubah: [], perluReload: false,
            alasan: 'grup ' + grupId + ' butuh objek {id:nilai}' };
        const saring = {};
        for (const id of grup.kontrol)
          if (id in pilihan) saring[id] = pilihan[id];
        const h = terapkanBanyak(saring, 'simple:' + grupId);
        return { ok: true, berubah: h.berubah.map(b => b.id), perluReload: h.perluReload };
      }
      const p = grup.pilihan.find(x => x.id === pilihan);
      if (!p) return { ok: false, berubah: [], perluReload: false,
        alasan: 'pilihan simple tidak dikenal: ' + pilihan };
      const h = terapkanBanyak({ [grup.pengaturan]: p.id, ...p.terapkan },
        'simple:' + grupId);
      return { ok: true, berubah: h.berubah.map(b => b.id), perluReload: h.perluReload };
    }

    function resetKategori(kategori) {
      if (!KATEGORI.includes(kategori))
        return { ok: false, berubah: [], perluReload: false,
          alasan: 'kategori tidak dikenal: ' + kategori };
      const peta = {};
      for (const r of REGISTRY) if (r.kategori === kategori) peta[r.id] = r.default;
      const h = terapkanBanyak(peta, 'reset-kategori:' + kategori);
      return { ok: true, berubah: h.berubah.map(b => b.id), perluReload: h.perluReload };
    }
    function resetSemua() {
      const peta = {};
      for (const r of REGISTRY) peta[r.id] = r.default;
      const h = terapkanBanyak(peta, 'reset-semua');
      // tulis ulang walau tidak ada yang berubah: storage bersih dari
      // sisa nilai lama yang tidak dikenal.
      simpan();
      return { ok: true, berubah: h.berubah.map(b => b.id), perluReload: h.perluReload };
    }

    function cari(teks) {
      const kata = String(teks || '').toLowerCase().split(/\s+/).filter(Boolean);
      const hasil = daftar();
      if (!kata.length) return hasil;
      return hasil.filter(r => {
        const hay = (r.id + ' ' + r.nama + ' ' + r.deskripsi + ' ' + r.kategori +
          ' ' + r.kataKunci.join(' ')).toLowerCase();
        return kata.every(k => hay.includes(k));
      });
    }

    function simpan() {
      // hanya nilai custom yang disimpan: default masa depan tetap berlaku
      const custom = {};
      for (const r of REGISTRY)
        if (nilaiMap[r.id] !== r.default) custom[r.id] = nilaiMap[r.id];
      try {
        storage.setItem(KUNCI_STORAGE, JSON.stringify(
          { versiPengaturan: VERSI_PENGATURAN, nilai: custom }));
        return true;
      } catch (e) { return false; }
    }

    // Muat + migrasi aman dari versi lama / data rusak:
    // id tak dikenal & berbau kredensial dibuang, rentang dijepit,
    // tipe salah / pilihan tak dikenal -> default.
    function muat() {
      const laporan = { ok: true, dariVersi: null, dibuang: [], dijepit: [],
        keDefault: [] };
      let mentah = null;
      try { mentah = storage.getItem(KUNCI_STORAGE); } catch (e) { /* abaikan */ }
      for (const r of REGISTRY) nilaiMap[r.id] = r.default;
      if (!mentah) return laporan;
      let data;
      try { data = JSON.parse(mentah); } catch (e) {
        laporan.ok = false; laporan.alasan = 'JSON rusak, memakai default';
        return laporan;
      }
      if (!data || typeof data !== 'object') { laporan.ok = false; return laporan; }
      laporan.dariVersi = data.versiPengaturan !== undefined
        ? data.versiPengaturan : (data.versi !== undefined ? data.versi : 1);
      const peta = (data.nilai && typeof data.nilai === 'object') ? data.nilai
        : (data.pengaturan && typeof data.pengaturan === 'object') ? data.pengaturan
        : data;
      for (const [id, v] of Object.entries(peta)) {
        if (id === 'versiPengaturan' || id === 'versi') continue;
        const reg = PER_ID.get(id);
        if (!reg || BERBAU_KREDENSIAL.test(id)) { laporan.dibuang.push(id); continue; }
        const n = normalisasi(reg, v);
        if (!n.ok) { laporan.keDefault.push(id); continue; }
        if (n.dijepit) laporan.dijepit.push(id);
        nilaiMap[id] = n.nilai;
      }
      return laporan;
    }

    function dengar(fn) {
      pendengar.add(fn);
      return () => pendengar.delete(fn);
    }

    muat();
    return { semua, daftar, nilai, atur, terapkanPresetSimple, resetKategori,
      resetSemua, status, cari, simpan, muat, dengar,
      registry: REGISTRY, grupSimple: GRUP_SIMPLE,
      versiPengaturan: VERSI_PENGATURAN, kunciStorage: KUNCI_STORAGE };
  }

  const Pengaturan = { buatPengaturan, REGISTRY, GRUP_SIMPLE, KATEGORI,
    VERSI_PENGATURAN, KUNCI_STORAGE };
  if (typeof module !== 'undefined' && module.exports) module.exports = Pengaturan;
  global.Pengaturan = Pengaturan;
})(typeof window !== 'undefined' ? window : globalThis);
