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
 *   ekspresi : netral | senyum | sedih | menangis | kaget | lelah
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
  const amplop = p => halus(Math.min(p * 3.2, (1 - p) * 3.2, 1));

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
    'usap-air-mata': 2.4, 'tutup-wajah': 2.8, 'pegang-dada': 2.6,
    'angkat-bahu': 1.8, 'tepuk-bahu': 1.8, 'serahkan': 2.4,
    'garuk-kepala': 2.2, 'menengadah': 3.0, 'tunduk': 3.0,
    'angguk': 1.1, 'angguk-lemah': 1.8, 'geleng': 1.1, 'geleng-pelan': 2.0,
    'lompat': 0.9, 'acung-jempol': 1.8, 'tepuk-tangan': 2.0,
    'usap-dada': 2.6, 'tangan-di-pipi': 2.8,
  };
  // gesture yang ditahan selama belum diganti gesture/postur lain
  const TAHAN = ['tangan-belakang', 'tangan-saku', 'pegang-cangkir',
    'berdoa', 'silang-tangan', 'tangan-di-lutut', 'pegang-kentongan'];
  const POSTUR = ['berdiri', 'duduk', 'duduk-lantai', 'bersandar',
    'membungkuk', 'berlutut', 'tiduran', 'sedih', 'duduk-sedih'];
  const EKSPRESI = ['netral', 'senyum', 'sedih', 'menangis', 'kaget', 'lelah'];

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
        p.badanX = s ? 0.22 : 0.12;                            // membungkuk sedih
        p.kepalaX = s ? 0.24 : 0.05;
        p.bahuKiriX = p.bahuKananX = -0.78;                    // tangan di lutut
        p.sikuKiriX = p.sikuKananX = -0.28;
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
        p.badanX = 0.3 + napas * 0.025;                        // bahu turun, dada kempis
        p.kepalaX = 0.48; p.kepalaZ = 0.07;
        p.bahuKiriX = p.bahuKananX = -0.12;
        p.bahuKiriZ = p.bahuKananZ = 0.02;                     // lengan menggantung lemas
        p.sikuKiriX = p.sikuKananX = -0.18;
        p.lututKiriX = p.lututKananX = 0.1;
        p.akarY = -0.06;
        break;
      }
      default: break; // berdiri: idle hidup ditambah di hitung()
    }
  }

  function terapkanGesture(p, nama, e, t) {
    // e = amplop 0..1; semua offset dikali e supaya masuk/keluar halus
    switch (nama) {
      case 'lambai':
        p.bahuKananX -= 2.75 * e; p.bahuKananZ += 0.3 * e;
        p.sikuKananX += (Math.sin(t * 11) * 0.55 - 0.25) * e;
        p.kepalaZ += 0.1 * e;
        break;
      case 'lambai-pelan':                                     // dadah perpisahan, pelan & berat
        p.bahuKananX -= 2.3 * e; p.bahuKananZ += 0.35 * e;
        p.sikuKananX += (Math.sin(t * 3.4) * 0.4 - 0.3) * e;
        p.kepalaX += 0.14 * e; p.badanX += 0.08 * e;
        break;
      case 'menunjuk':
        p.bahuKananX -= 1.5 * e; p.sikuKananX += 0.3 * e;      // siku lurus menunjuk
        p.badanY -= 0.18 * e; p.kepalaY -= 0.15 * e;
        break;
      case 'usap-air-mata':
        p.bahuKananX -= 1.15 * e; p.sikuKananX -= 2.15 * e;    // tangan ke wajah
        p.bahuKananZ -= 0.3 * e;
        p.pergelanganKananX += Math.sin(t * 5.2) * 0.35 * e;  // mengusap
        p.kepalaX += 0.16 * e; p.kepalaZ += 0.12 * e; p.badanX += 0.1 * e;
        break;
      case 'tutup-wajah':
        p.bahuKiriX -= 1.2 * e; p.bahuKananX -= 1.2 * e;
        p.sikuKiriX -= 2.2 * e; p.sikuKananX -= 2.2 * e;
        p.bahuKiriZ -= 0.35 * e; p.bahuKananZ -= 0.35 * e;
        p.kepalaX += 0.28 * e; p.badanX += 0.16 * e;
        p.badanZ += Math.sin(t * 6.5) * 0.02 * e;              // bahu bergetar menangis
        break;
      case 'pegang-dada':
        p.bahuKananX -= 0.55 * e; p.sikuKananX -= 1.75 * e;
        p.bahuKananZ -= 0.3 * e;
        p.kepalaX += 0.22 * e; p.badanX += 0.1 * e;
        break;
      case 'usap-dada':
        p.bahuKananX -= 0.55 * e; p.sikuKananX -= 1.7 * e;
        p.bahuKananZ -= 0.3 * e;
        p.pergelanganKananX += Math.sin(t * 3.6) * 0.3 * e;
        p.kepalaX += 0.18 * e;
        break;
      case 'angkat-bahu':
        p.bahuKiriZ += 0.65 * e; p.bahuKananZ += 0.65 * e;
        p.sikuKiriX -= 0.9 * e; p.sikuKananX -= 0.9 * e;
        p.kepalaZ += 0.16 * e; p.badanY += 0.06 * e;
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
      case 'garuk-kepala':
        p.bahuKananX -= 2.5 * e; p.sikuKananX -= 1.9 * e;
        p.pergelanganKananX += Math.sin(t * 9) * 0.3 * e;
        p.kepalaZ += 0.18 * e;
        break;
      case 'menengadah':
        p.kepalaX -= 0.52 * e; p.badanX -= 0.1 * e;
        p.bahuKiriX -= 0.35 * e; p.bahuKananX -= 0.35 * e;
        p.sikuKiriX -= 0.5 * e; p.sikuKananX -= 0.5 * e;
        break;
      case 'tunduk':
        p.kepalaX += 0.4 * e; p.badanX += 0.18 * e;
        p.bahuKiriZ -= 0.04 * e; p.bahuKananZ -= 0.04 * e;
        break;
      case 'tangan-di-pipi':
        p.bahuKananX -= 0.9 * e; p.sikuKananX -= 2.3 * e;
        p.kepalaZ += 0.22 * e; p.kepalaX += 0.15 * e;
        break;
      case 'angguk':
        p.kepalaX += Math.sin(Math.min(1, e) * Math.PI * 2.2) * 0.3;
        break;
      case 'angguk-lemah':
        p.kepalaX += (0.22 + Math.sin(t * 2.6) * 0.12) * e;
        p.badanX += 0.06 * e;
        break;
      case 'geleng':
        p.kepalaY += Math.sin(t * 7.5) * 0.42 * e;
        break;
      case 'geleng-pelan':
        p.kepalaY += Math.sin(t * 2.8) * 0.34 * e;
        p.kepalaX += 0.18 * e;
        break;
      case 'acung-jempol':
        p.bahuKananX -= 0.85 * e; p.sikuKananX -= 1.5 * e;
        p.kepalaZ += 0.1 * e;
        break;
      case 'tepuk-tangan':
        p.bahuKiriX -= 0.95 * e; p.bahuKananX -= 0.95 * e;
        p.sikuKiriX -= 0.55 * e; p.sikuKananX -= 0.55 * e;
        p.bahuKiriZ += (-0.3 + Math.abs(Math.sin(t * 8)) * 0.35) * e;
        p.bahuKananZ += (-0.3 + Math.abs(Math.sin(t * 8)) * 0.35) * e;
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
        p.bahuKananX -= 0.62 * e; p.sikuKananX -= 1.55 * e;
        p.bahuKiriX -= 0.4 * e; p.sikuKiriX -= 1.15 * e;       // dua tangan memegang cangkir
        p.bahuKiriZ -= 0.25 * e; p.bahuKananZ -= 0.25 * e;
        p.kepalaX += (0.16 + Math.max(0, Math.sin(t * 0.55)) * 0.14) * e; // sesekali menunduk menyeruput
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
      default: break;
    }
  }

  /*
   * hitung(keadaan, t, fase, amp)
   *   keadaan: {animasi, postur, gesture, gestureT, gestureDurasi, ekspresi}
   *   t: jam lokal karakter (detik), fase: fase langkah, amp: amplitudo jalan 0..1
   */
  function hitung(keadaan, t, fase, amp) {
    const p = poseKosong();
    const animasi = keadaan.animasi || 'idle';
    const postur = keadaan.postur || 'berdiri';
    const ekspresi = keadaan.ekspresi || 'netral';
    const sedih = ekspresi === 'sedih' || ekspresi === 'menangis' || ekspresi === 'lelah'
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
      const geser = Math.sin(t * 0.62);                        // berat badan pindah kaki
      p.akarX = geser * 0.035;
      p.badanZ = geser * 0.035 + napas * 0.008;
      p.badanX = 0.02 + napas * 0.012;
      p.bahuKiriX = Math.sin(t * 2.1) * 0.055;
      p.bahuKananX = -Math.sin(t * 2.1) * 0.055;
      p.sikuKiriX -= 0.05 + Math.sin(t * 1.3) * 0.04;
      p.sikuKananX -= 0.05 - Math.sin(t * 1.3) * 0.04;
      p.pergelanganKiriX = Math.sin(t * 1.8) * 0.08;
      p.pergelanganKananX = -Math.sin(t * 1.8) * 0.08;
      p.kepalaY = Math.sin(t * 0.45) * 0.16 + Math.sin(t * 0.23) * 0.1; // menoleh pelan
      p.kepalaZ = Math.sin(t * 1.1) * 0.035;
      p.kepalaX = Math.sin(t * 0.8) * 0.03;
      p.lututKiriX = 0.04 + Math.max(0, geser) * 0.06;
      p.lututKananX = 0.04 + Math.max(0, -geser) * 0.06;
      if (sedih) {                                             // helaan napas berat
        const hela = Math.max(0, Math.sin(t * 0.5)) ** 3;
        p.badanX += 0.05 + hela * 0.05;
        p.kepalaX += 0.3;
        p.bahuKiriZ -= 0.05; p.bahuKananZ -= 0.05;
      }
    }

    // --- jalan / lari ---
    if (amp > 0.01) {
      const ayun = Math.sin(f), ayun2 = Math.sin(f + Math.PI);
      const ayunLengan = (lari ? 0.95 : 0.62) * amp;
      const ayunKaki = (lari ? 1.05 : 0.68) * amp;
      const sikuDasar = lari ? 0.95 : 0.38;
      const tekuk = fk => Math.max(0, Math.sin(fk - 2.2)) * (lari ? 1.5 : 0.85) * amp;
      p.akarY += Math.abs(Math.cos(f)) * 0.085 * amp;
      p.badanX += (lari ? 0.34 : 0.13) * amp + Math.sin(f * 2) * 0.03 * amp;
      p.badanY += -ayun * 0.18 * amp;
      p.badanZ += -Math.sin(f) * 0.05 * amp;
      p.kepalaX += -(lari ? 0.34 : 0.13) * 0.55 * amp + Math.sin(f * 2 + 0.7) * 0.05 * amp;
      p.kepalaZ += Math.sin(f + 0.6) * 0.07 * amp;
      p.bahuKiriX = ayun2 * ayunLengan;
      p.bahuKananX = ayun * ayunLengan;
      p.bahuKiriZ += Math.sin(f) * 0.04 * amp;
      p.bahuKananZ += Math.sin(f) * 0.04 * amp;
      p.sikuKiriX = -(sikuDasar * amp + 0.12 + Math.max(0, Math.sin(f + Math.PI - 0.8)) * 0.4 * amp);
      p.sikuKananX = -(sikuDasar * amp + 0.12 + Math.max(0, Math.sin(f - 0.8)) * 0.4 * amp);
      p.pergelanganKiriX = Math.sin(f - 1.4) * 0.25 * amp;
      p.pergelanganKananX = Math.sin(f + Math.PI - 1.4) * 0.25 * amp;
      p.kakiKiriX = ayun * ayunKaki;
      p.kakiKananX = ayun2 * ayunKaki;
      p.lututKiriX = tekuk(f); p.lututKananX = tekuk(f + Math.PI);
      p.pergelanganKakiKiriX = -(p.kakiKiriX + p.lututKiriX) * 0.55 * amp;
      p.pergelanganKakiKananX = -(p.kakiKananX + p.lututKananX) * 0.55 * amp;
      if (sedih) { p.kepalaX += 0.3 * amp; p.badanX += 0.12 * amp; } // jalan gontai
    }

    // --- ngobrol: tangan ikut bicara ---
    if (animasi === 'ngobrol' && !bergerak) {
      const g = Math.sin(t * 3.1), g2 = Math.sin(t * 2.3 + 1.2);
      p.bahuKananX -= 0.45 + g * 0.22;
      p.sikuKananX -= 0.85 + g2 * 0.3;
      p.bahuKiriX -= 0.3 + g2 * 0.18;
      p.sikuKiriX -= 0.7 - g * 0.25;
      p.kepalaX += Math.max(0, Math.sin(t * 2.6)) * 0.14;
      p.kepalaZ += Math.sin(t * 1.9) * 0.06;
      p.badanX += 0.07 + Math.sin(t * 2.6) * 0.02;
      p.badanY += Math.sin(t * 1.4) * 0.06;
    }

    // --- postur menimpa idle (tapi tidak saat berjalan) ---
    if (!bergerak && postur !== 'berdiri') terapkanPostur(p, postur, t, sedih);
    else if (!bergerak && sedih && postur === 'berdiri') terapkanPostur(p, 'sedih', t, true);

    // --- ekspresi memengaruhi kepala/bahu ---
    if (ekspresi === 'kaget') {
      p.kepalaX -= 0.16; p.bahuKiriZ += 0.3; p.bahuKananZ += 0.3;
      p.sikuKiriX -= 0.5; p.sikuKananX -= 0.5; p.badanX -= 0.05;
    } else if (ekspresi === 'senyum') {
      p.kepalaX -= 0.05; p.kepalaZ += Math.sin(t * 1.6) * 0.03;
    } else if (ekspresi === 'menangis') {
      p.badanZ += Math.sin(t * 7) * 0.018;                     // sesenggukan
      p.kepalaX += 0.12 + Math.sin(t * 7) * 0.02;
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
          p.bahuKiriX -= 2.4 * e; p.bahuKananX -= 2.4 * e;
          p.kakiKiriX -= 0.35 * e; p.kakiKananX -= 0.15 * e;
          p.lututKiriX += 0.8 * e; p.lututKananX += 0.55 * e;
        } else p.squash = Math.sin((pr - 0.78) / 0.22 * Math.PI) * 0.17;
      } else if (TAHAN.includes(nama)) {
        terapkanGesture(p, nama, 1, t);
      } else if (GESTURE[nama]) {
        const dur = keadaan.gestureDurasi || GESTURE[nama];
        const pr = jepit((keadaan.gestureT || 0) / dur, 0, 1);
        terapkanGesture(p, nama, amplop(pr), t);
      }
    }
    p.squash += napas * 0.006;
    return p;
  }

  global.Gesture = { hitung, poseKosong, KUNCI, GESTURE, TAHAN, POSTUR, EKSPRESI };
})(typeof window !== 'undefined' ? window : globalThis);
