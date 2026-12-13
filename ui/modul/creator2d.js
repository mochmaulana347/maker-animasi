/*
 * Creator2D — pembuat karakter 2D modular (panel kiri, ±300px).
 *
 * API untuk parent:
 *   Creator2D.pasang(el, { onPakai(karakterData), karakterAwal })
 *     -> { hancurkan(), dapatKarakter(), aturKarakter(data), segarkan() }
 *   Bila elemen #creator2d ada saat DOMContentLoaded, otomatis terpasang;
 *   tombol "Pakai di naskah" lalu memancarkan CustomEvent
 *   'creator2d:pakai' (detail = data karakter) dan menyimpan pilihan ke
 *   localStorage 'maker.karakter2d.terpilih'. Memanggil pasang() lagi pada
 *   elemen yang sama hanya mengganti callback/opsi (tidak menggandakan UI).
 *
 * Bergantung pada global Karakter2D (modul karakter2d.js) untuk preset,
 * library, dan svgBagian(). Bila modul itu belum dimuat, panel menunggu
 * (cek berkala) sambil memakai data + penggambar SVG cadangan internal,
 * lalu beralih ke modul asli begitu muncul — app tidak pernah crash.
 *
 * Logika murni (tanpa DOM, diuji di scripts/uji-creator2d.js):
 *   namaFileKeBagian(namaFile, daftarBagian?)
 *   gabungImporSVG(karakter, [{name, text}], daftarBagian?)
 *   ringkasKarakter(karakter), isiDefaultKarakter(data), sanitasiSVG(teks)
 */
(function (global) {
  'use strict';

  /* ================= konstanta & logika murni ================= */

  var KUNCI_TERPILIH = 'maker.karakter2d.terpilih';
  var KUNCI_LIBRARY_CADANGAN = 'maker.karakter2d.library';

  // Nama bagian kanonik (dipakai bila Karakter2D.BAGIAN belum ada).
  // Sama dengan kunci Karakter2D.BAGIAN (L = kiri karakter = kanan penonton).
  var BAGIAN_KANONIK = ['accessory', 'armUpperR', 'armLowerR', 'handR',
    'legUpperR', 'legLowerR', 'feetR', 'legUpperL', 'legLowerL', 'feetL',
    'torso', 'clothing', 'armUpperL', 'armLowerL', 'handL', 'neck', 'head',
    'hair', 'nose', 'eyeL', 'eyeR', 'browL', 'browR', 'mouth'];

  var EKSPRESI_CADANGAN = ['netral', 'senang', 'sedih', 'marah', 'kaget',
    'takut', 'bingung', 'malu', 'tertawa', 'menangis', 'ngantuk', 'curiga',
    'bangga'];

  // Pilihan model cadangan; bila Karakter2D menyediakan daftar sendiri
  // (MODEL / OPSI_MODEL / MODEL_MATA dst.) daftar itu yang dipakai, dan
  // nilai karakter saat ini selalu ditambahkan bila belum ada di daftar.
  // Sama dengan Karakter2D.MODEL.
  var MODEL_CADANGAN = {
    mata: ['bulat', 'oval', 'sipit', 'kotak'],
    alis: ['lengkung', 'lurus', 'tebal', 'tipis'],
    mulut: ['standar', 'kecil', 'lebar'],
    rambut: ['pendek', 'panjang', 'kuncir', 'botak', 'helm', 'topi', 'hijab'],
    aksesori: ['tidak-ada', 'tas', 'ransel', 'box'],
    pakaian: ['kaos', 'seragam', 'jaket', 'kemeja'],
    celana: ['panjang', 'pendek', 'rok']
  };

  // Alias nama file (Inggris + Indonesia) -> bagian kanonik.
  var ALIAS_BAGIAN = {
    head: 'head', kepala: 'head', wajah: 'head',
    hair: 'hair', rambut: 'hair',
    hairback: 'hair_back', rambutbelakang: 'hair_back',
    torso: 'torso', badan: 'torso', dada: 'torso', body: 'torso',
    clothes: 'clothes', clothing: 'clothes', pakaian: 'clothes',
    baju: 'clothes', shirt: 'clothes', atasan: 'clothes',
    pants: 'pants', celana: 'pants', bawahan: 'pants',
    armupper: 'arm_upper', upperarm: 'arm_upper', lenganatas: 'arm_upper',
    forearm: 'forearm', armlower: 'forearm', lowerarm: 'forearm',
    lenganbawah: 'forearm',
    arm: 'arm_upper', lengan: 'arm_upper',
    hand: 'hand', tangan: 'hand',
    legupper: 'leg_upper', upperleg: 'leg_upper', thigh: 'leg_upper',
    paha: 'leg_upper',
    leglower: 'leg_lower', lowerleg: 'leg_lower', shin: 'leg_lower',
    betis: 'leg_lower',
    leg: 'leg_upper', tungkai: 'leg_upper',
    foot: 'foot', feet: 'foot', kaki: 'foot', sepatu: 'foot', shoe: 'foot',
    eye: 'eye', eyes: 'eye', mata: 'eye',
    brow: 'brow', brows: 'brow', eyebrow: 'brow', alis: 'brow',
    mouth: 'mouth', mulut: 'mouth',
    nose: 'nose', hidung: 'nose',
    accessory: 'accessory', aksesori: 'accessory', aksesoris: 'accessory',
    tas: 'accessory', ransel: 'accessory', box: 'accessory',
    neck: 'neck', leher: 'neck'
  };

  function klon(x) {
    return x == null ? x : JSON.parse(JSON.stringify(x));
  }
  function jepit(v, min, maks, bawaan) {
    v = Number(v);
    if (!isFinite(v)) return bawaan;
    return Math.min(maks, Math.max(min, v));
  }
  function teks(v, bawaan) {
    return (typeof v === 'string' && v.trim()) ? v : bawaan;
  }
  function warnaValid(v, bawaan) {
    return (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim()))
      ? v.trim().toLowerCase() : bawaan;
  }
  // "Arm_Upper-L.svg" / "folder\\mata kanan.svg" -> "armupperl" / "matakanan"
  function normalKunci(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  }

  var idUrut = 0;
  function buatId(nama) {
    var slug = String(nama || 'karakter').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'karakter';
    idUrut++;
    return slug + '-' + Date.now().toString(36) + idUrut.toString(36);
  }

  // Lengkapi data karakter (impor/preset/library) ke skema v1 penuh.
  // Tidak mengubah objek masukan.
  function isiDefaultKarakter(data) {
    var d = (data && typeof data === 'object') ? klon(data) : {};
    var p = d.proporsi || {}, w = d.warna || {}, o = d.outline || {},
      m = d.model || {};
    var out = {
      versi: 1,
      id: teks(d.id, buatId(d.nama)),
      nama: teks(d.nama, 'Karakter Baru'),
      proporsi: {
        kepala: jepit(p.kepala, 0.6, 1.6, 1),
        lebarBadan: jepit(p.lebarBadan, 0.6, 1.6, 1),
        panjangLengan: jepit(p.panjangLengan, 0.6, 1.4, 1),
        panjangKaki: jepit(p.panjangKaki, 0.6, 1.4, 1)
      },
      warna: {
        kulit: warnaValid(w.kulit, '#f2c79b'),
        rambut: warnaValid(w.rambut, '#2b2118'),
        pakaian: warnaValid(w.pakaian, '#2ea36b'),
        celana: warnaValid(w.celana, '#33526e'),
        aksesori: warnaValid(w.aksesori, '#ffb02e'),
        outline: warnaValid(w.outline || o.warna, '#241a12')
      },
      outline: {
        tebal: jepit(o.tebal, 0, 12, 3),
        warna: warnaValid(o.warna || w.outline, '#241a12')
      },
      model: {
        mata: teks(m.mata, 'bulat'),
        alis: teks(m.alis, 'lengkung'),
        mulut: teks(m.mulut, 'standar'),
        rambut: teks(m.rambut, 'pendek'),
        aksesori: teks(m.aksesori, 'tidak-ada'),
        pakaian: teks(m.pakaian, 'kaos'),
        celana: teks(m.celana, 'panjang')
      },
      rig: (d.rig && typeof d.rig === 'object' && !Array.isArray(d.rig))
        ? d.rig : {},
      ekspresiBawaan: teks(d.ekspresiBawaan, 'netral'),
      asetSVG: (d.asetSVG && typeof d.asetSVG === 'object'
        && !Array.isArray(d.asetSVG)) ? d.asetSVG : {}
    };
    if (typeof d.thumbnail === 'string' && d.thumbnail) {
      out.thumbnail = d.thumbnail;
    }
    // aset potongan gambar user ikut tersimpan di library creator
    if (d.asetGambar && typeof d.asetGambar === 'object' &&
        !Array.isArray(d.asetGambar)) out.asetGambar = d.asetGambar;
    if (d.asetGambarEkspresi && typeof d.asetGambarEkspresi === 'object' &&
        !Array.isArray(d.asetGambarEkspresi))
      out.asetGambarEkspresi = d.asetGambarEkspresi;
    if (d.sembunyikanTanpaGambar) out.sembunyikanTanpaGambar = true;
    return out;
  }

  // Buang skrip & handler dari SVG impor sebelum disimpan/ditampilkan.
  function sanitasiSVG(teksSvg) {
    if (typeof teksSvg !== 'string') return '';
    return teksSvg
      .replace(/<script[\s\S]*?<\/script\s*>/gi, '')
      .replace(/<script[^>]*\/?>/gi, '')
      .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/(href|xlink:href)\s*=\s*(["'])\s*javascript:[\s\S]*?\2/gi,
        '$1="#"')
      .trim();
  }

  function adalahSVG(teksSvg) {
    return typeof teksSvg === 'string' && /<svg[\s>]/i.test(teksSvg);
  }

  /*
   * Nama file -> nama bagian. Bila daftarBagian (Karakter2D.BAGIAN)
   * diberikan, hasil disesuaikan ke ejaan persis di daftar itu
   * (mis. file lengan_atas.svg -> "armUpper" bila itu nama resminya).
   * Mengembalikan null bila tidak dikenali.
   */
  function namaFileKeBagian(namaFile, daftarBagian) {
    if (!namaFile) return null;
    var dasar = String(namaFile).split(/[\\/]/).pop()
      .replace(/\.[^.]*$/, '');
    // buang awalan umum: karakter-, char-, bagian-, part-
    dasar = dasar.replace(/^(karakter|char|bagian|part)[-_ ]+/i, '');
    var kunci = normalKunci(dasar);
    if (!kunci) return null;
    // akhiran sisi (-l/-r/-kiri/-kanan) dipertahankan sebagai bagian utuh
    // hanya bila daftar resmi memang punya varian bersisi.
    var sisi = null, kunciInti = kunci;
    var mSisi = kunci.match(/^(.*?)(kiri|kanan|left|right|l|r)$/);
    if (mSisi && ALIAS_BAGIAN[mSisi[1]]) {
      kunciInti = mSisi[1];
      sisi = /^(kiri|left|l)$/.test(mSisi[2]) ? 'l' : 'r';
    }
    var kanonik = ALIAS_BAGIAN[kunci] || ALIAS_BAGIAN[kunciInti] || null;
    var daftar = Array.isArray(daftarBagian) ? daftarBagian : null;
    if (daftar && daftar.length) {
      var perKunci = {};
      daftar.forEach(function (b) { perKunci[normalKunci(b)] = b; });
      if (perKunci[kunci]) return perKunci[kunci];
      if (kanonik) {
        if (sisi && perKunci[normalKunci(kanonik) + sisi]) {
          return perKunci[normalKunci(kanonik) + sisi];
        }
        if (perKunci[normalKunci(kanonik)]) {
          return perKunci[normalKunci(kanonik)];
        }
        // ejaan resmi bisa berbahasa Indonesia (mulut/rambut/dst.)
        for (var i = 0; i < daftar.length; i++) {
          if (ALIAS_BAGIAN[normalKunci(daftar[i])] === kanonik) {
            return daftar[i];
          }
        }
        // bagian kanonik tidak ada di daftar resmi: tetap simpan dengan
        // nama kanonik (asetSVG), preview Creator tetap menggambarnya.
        return kanonik;
      }
      return null;
    }
    return kanonik;
  }

  /*
   * Gabungkan file SVG impor ke asetSVG karakter (murni, tanpa mutasi).
   * daftarFile: [{name, text}]. Hasil: {karakter, diterima:[{name,bagian}],
   * dilewati:[{name, alasan}]}.
   */
  function gabungImporSVG(karakter, daftarFile, daftarBagian) {
    var hasil = isiDefaultKarakter(karakter);
    var diterima = [], dilewati = [];
    (Array.isArray(daftarFile) ? daftarFile : []).forEach(function (f) {
      var nama = f && f.name ? String(f.name) : '(tanpa nama)';
      if (!f || !adalahSVG(f.text)) {
        dilewati.push({ name: nama, alasan: 'bukan SVG' });
        return;
      }
      var bagian = namaFileKeBagian(nama, daftarBagian);
      if (!bagian) {
        dilewati.push({ name: nama, alasan: 'nama file tidak dikenali' });
        return;
      }
      var bersih = sanitasiSVG(f.text);
      // Bagian generik (eye.svg) yang tidak ada di daftar resmi tetapi
      // punya varian bersisi (eyeL/eyeR) disimpan ke kedua sisi, supaya
      // tidak dibuang validasiKarakter saat library dimuat ulang.
      var tujuan = [bagian];
      if (Array.isArray(daftarBagian) && daftarBagian.length &&
          daftarBagian.indexOf(bagian) < 0) {
        var sisi = { eye: ['eyeL', 'eyeR'], brow: ['browL', 'browR'],
          arm_upper: ['armUpperL', 'armUpperR'],
          forearm: ['armLowerL', 'armLowerR'],
          hand: ['handL', 'handR'],
          leg_upper: ['legUpperL', 'legUpperR'],
          leg_lower: ['legLowerL', 'legLowerR'],
          foot: ['feetL', 'feetR'] }[bagian];
        if (sisi && sisi.every(function (b) {
          return daftarBagian.indexOf(b) >= 0;
        })) tujuan = sisi;
      }
      tujuan.forEach(function (b) { hasil.asetSVG[b] = bersih; });
      diterima.push({ name: nama, bagian: tujuan.join('+') });
    });
    return { karakter: hasil, diterima: diterima, dilewati: dilewati };
  }

  // Ringkasan aman untuk daftar/status; tahan data kosong/rusak.
  function ringkasKarakter(karakter) {
    var k = isiDefaultKarakter(
      (karakter && typeof karakter === 'object') ? karakter : {});
    var bagianCustom = Object.keys(k.asetSVG).filter(function (b) {
      return adalahSVG(k.asetSVG[b]);
    }).sort();
    return {
      id: k.id,
      nama: k.nama,
      ekspresiBawaan: k.ekspresiBawaan,
      jumlahAset: bagianCustom.length,
      bagianCustom: bagianCustom,
      punyaThumbnail: !!k.thumbnail,
      proporsi: klon(k.proporsi),
      warna: klon(k.warna),
      model: klon(k.model)
    };
  }

  /* ======== cadangan minimal bila Karakter2D belum/tidak ada ======== */

  function presetCadangan(id, nama, ubah) {
    var k = isiDefaultKarakter({ id: id, nama: nama });
    ubah(k);
    return k;
  }
  var PRESET_CADANGAN = {
    anak_sekolah: presetCadangan('anak_sekolah', 'Anak Sekolah', function (k) {
      k.proporsi.kepala = 1.12; k.proporsi.lebarBadan = 0.92;
      k.warna.pakaian = '#f7f7f2'; k.warna.celana = '#b03030';
      k.warna.aksesori = '#c0392b';
      k.model.pakaian = 'seragam'; k.model.aksesori = 'tas';
      k.model.celana = 'pendek';
      k.ekspresiBawaan = 'senang';
    }),
    ojol: presetCadangan('ojol', 'Ojol', function (k) {
      k.warna.kulit = '#c98d5f';
      k.warna.pakaian = '#00aa13'; k.warna.celana = '#2e3138';
      k.warna.aksesori = '#008f10';
      k.model.mata = 'oval'; k.model.alis = 'tebal';
      k.model.pakaian = 'jaket'; k.model.rambut = 'helm';
      k.model.aksesori = 'box';
    })
  };

  function svgCadangan(bagianMentah, k, wajah) {
    // eyeL/eyeR, armUpperL, feetR, ... digambar sama seperti bentuk dasarnya
    var bagian = String(bagianMentah)
      .replace(/^(eye|brow|hand|armUpper|armLower|legUpper|legLower|feet)[LR]$/,
        '$1');
    var w = k.warna, o = k.outline;
    var garis = 'stroke="' + o.warna + '" stroke-width="' + o.tebal +
      '" stroke-linejoin="round" stroke-linecap="round"';
    var ekspresi = (wajah && wajah.ekspresi) || k.ekspresiBawaan;
    function bungkus(viewBox, isi) {
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + viewBox +
        '">' + isi + '</svg>';
    }
    switch (bagian) {
      case 'head':
        return bungkus('0 0 100 108',
          '<rect x="6" y="4" width="88" height="100" rx="34" fill="' +
          w.kulit + '" ' + garis + '/>');
      case 'hair': case 'hair_back': {
        if (k.model.rambut === 'botak') return '';
        var warnaRambut = (k.model.rambut === 'helm' ||
          k.model.rambut === 'topi') ? w.aksesori : w.rambut;
        var panjang = (k.model.rambut === 'panjang' ||
          k.model.rambut === 'hijab') ? 96 : 52;
        return bungkus('0 0 100 108',
          '<path d="M4 ' + panjang + ' Q2 2 50 2 Q98 2 96 ' + panjang +
          ' Q78 26 50 28 Q22 26 4 ' + panjang + 'Z" fill="' + warnaRambut +
          '" ' + garis + '/>');
      }
      case 'eye': {
        var isi = k.model.mata === 'sipit'
          ? '<path d="M4 12 Q14 6 24 12" fill="none" ' + garis + '/>'
          : k.model.mata === 'tertutup' || ekspresi === 'ngantuk'
            ? '<path d="M4 10 Q14 16 24 10" fill="none" ' + garis + '/>'
            : '<ellipse cx="14" cy="12" rx="7" ry="10" fill="#fff" ' +
              garis + '/><circle cx="14" cy="13" r="3.6" fill="' +
              o.warna + '"/>';
        return bungkus('0 0 28 24', isi);
      }
      case 'brow': {
        var miring = (ekspresi === 'marah') ? 'M3 6 L25 14'
          : (ekspresi === 'sedih' || ekspresi === 'takut') ? 'M3 14 L25 6'
            : 'M3 12 Q14 5 25 12';
        return bungkus('0 0 28 20', '<path d="' + miring + '" fill="none" ' +
          garis + '/>');
      }
      case 'mouth': {
        var d = (ekspresi === 'sedih' || ekspresi === 'menangis')
          ? 'M6 20 Q20 8 34 20'
          : (ekspresi === 'kaget' || ekspresi === 'takut')
            ? '' : 'M6 6 Q20 20 34 6';
        var isiM = d
          ? '<path d="' + d + '" fill="none" ' + garis + '/>'
          : '<ellipse cx="20" cy="12" rx="7" ry="9" fill="#7a3b2e" ' +
            garis + '/>';
        return bungkus('0 0 40 26', isiM);
      }
      case 'torso': case 'clothes': case 'clothing':
        return bungkus('0 0 100 110',
          '<path d="M14 6 H86 L94 104 H6Z" fill="' + w.pakaian + '" ' +
          garis + '/>');
      case 'pants':
        return bungkus('0 0 100 44',
          '<path d="M8 2 H92 L88 42 H56 L50 16 L44 42 H12Z" fill="' +
          w.celana + '" ' + garis + '/>');
      case 'arm_upper': case 'armUpper': case 'forearm': case 'armLower':
        return bungkus('0 0 34 84',
          '<rect x="5" y="3" width="24" height="78" rx="11" fill="' +
          (/armUpper|arm_upper/.test(bagian) ? w.pakaian : w.kulit) + '" ' + garis +
          '/>');
      case 'hand':
        return bungkus('0 0 32 34',
          '<circle cx="16" cy="17" r="13" fill="' + w.kulit + '" ' +
          garis + '/>');
      case 'leg_upper': case 'legUpper': case 'leg_lower': case 'legLower':
        return bungkus('0 0 38 84',
          '<rect x="6" y="3" width="26" height="78" rx="10" fill="' +
          (/legUpper|leg_upper/.test(bagian) ? w.celana : w.kulit) + '" ' + garis +
          '/>');
      case 'foot': case 'feet':
        return bungkus('0 0 46 24',
          '<path d="M4 20 V8 Q4 3 12 3 H26 Q42 3 42 20Z" fill="' +
          w.aksesori + '" ' + garis + '/>');
      case 'accessory': // tas/ransel/box di belakang torso
        if (k.model.aksesori === 'tidak-ada') return '';
        return bungkus('0 0 100 110',
          '<rect x="8" y="10" width="84" height="92" rx="16" fill="' +
          w.aksesori + '" ' + garis + '/>' +
          '<rect x="24" y="30" width="52" height="34" rx="8" fill="none" ' +
          garis + '/>');
      case 'neck':
        return bungkus('0 0 40 44',
          '<rect x="8" y="2" width="24" height="40" fill="' + w.kulit +
          '" ' + garis + '/>');
      case 'nose':
        return bungkus('0 0 24 30',
          '<path d="M14 3 Q20 16 12 24" fill="none" ' + garis + '/>');
      default:
        return '';
    }
  }

  function storageAman() {
    try {
      return (typeof localStorage !== 'undefined') ? localStorage : null;
    } catch (e) { return null; }
  }

  var KarakterCadangan = {
    BAGIAN: BAGIAN_KANONIK.slice(),
    EKSPRESI: EKSPRESI_CADANGAN.slice(),
    MULUT: MODEL_CADANGAN.mulut.slice(),
    PRESET: PRESET_CADANGAN,
    validasiKarakter: function (data) {
      var galat = [];
      if (!data || typeof data !== 'object') galat.push('bukan objek');
      else if (!data.nama) galat.push('nama kosong');
      return { ok: !galat.length, galat: galat };
    },
    buatKarakterBaru: function (nama) {
      return isiDefaultKarakter({ nama: nama || 'Karakter Baru' });
    },
    duplikat: function (data) {
      var k = isiDefaultKarakter(data);
      k.id = buatId(k.nama); k.nama = k.nama + ' salinan';
      return k;
    },
    muatLibrary: function () {
      var s = storageAman();
      try {
        var list = JSON.parse(s && s.getItem(KUNCI_LIBRARY_CADANGAN) || '[]');
        return Array.isArray(list) ? list : [];
      } catch (e) { return []; }
    },
    simpanLibrary: function (list) {
      var s = storageAman();
      if (s) s.setItem(KUNCI_LIBRARY_CADANGAN, JSON.stringify(list || []));
    },
    svgBagian: svgCadangan
  };

  /* ==================== UI (browser saja) ==================== */

  var CSS = [
    '.c2d{font-size:13px;color:var(--ink,#f6efe4)}',
    '.c2d details{border:1px solid var(--line,#463829);border-radius:10px;',
    'background:var(--panel2,#2e251c);padding:8px 10px;margin-bottom:10px}',
    '.c2d summary{cursor:pointer;font-weight:700;color:var(--acc,#ffb02e)}',
    '.c2d h3{font-size:11px;letter-spacing:.08em;text-transform:uppercase;',
    'color:var(--mut,#c9b8a3);margin:12px 0 6px}',
    '.c2d .baris2{display:flex;align-items:center;gap:8px;margin-bottom:7px}',
    '.c2d .baris2 label{flex:1.1;color:var(--mut,#c9b8a3);font-size:12.5px}',
    '.c2d .baris2 select,.c2d .baris2 input[type=text]{flex:1.3;min-width:0}',
    '.c2d .baris2 input[type=range]{flex:1.3;min-width:0}',
    '.c2d .baris2 input[type=color]{width:44px;height:30px;padding:2px;',
    'background:#1a140f;border:1px solid var(--line,#463829);border-radius:8px}',
    '.c2d .nilai{width:34px;text-align:right;font-variant-numeric:tabular-nums;',
    'color:var(--mut,#c9b8a3);font-size:12px}',
    '.c2d canvas.pratinjau{display:block;width:100%;max-width:264px;',
    'margin:8px auto;background:linear-gradient(#3a2d20,#241d17);',
    'border:1px solid var(--line,#463829);border-radius:10px}',
    '.c2d .seg2{display:flex;gap:4px;margin:6px 0}',
    '.c2d .seg2 button{flex:1;padding:0 4px}',
    '.c2d .seg2 button.on{background:var(--acc,#ffb02e);color:#2a1a00;border:0}',
    '.c2d .tombol{display:flex;flex-wrap:wrap;gap:4px;margin:6px 0}',
    '.c2d .tombol button{min-height:30px;font-size:12.5px;padding:0 9px}',
    '.c2d .daftar{max-height:168px;overflow:auto;display:flex;',
    'flex-direction:column;gap:4px;margin:6px 0}',
    '.c2d .daftar button{display:flex;align-items:center;gap:8px;text-align:left;',
    'min-height:36px;font-weight:500}',
    '.c2d .daftar button.on{border-color:var(--acc,#ffb02e);',
    'background:#3a2a16}',
    '.c2d .daftar img{width:26px;height:34px;object-fit:contain;',
    'background:#1a140f;border-radius:5px}',
    '.c2d .daftar .asal{margin-left:auto;font-size:10.5px;',
    'color:var(--mut,#c9b8a3);white-space:nowrap}',
    '.c2d .pesan{font-size:12px;color:var(--mut,#c9b8a3);min-height:16px;',
    'margin:6px 0;white-space:pre-wrap}',
    '.c2d .pesan.galat{color:#ff9a7a}',
    '.c2d .utama2{width:100%;margin-top:8px}'
  ].join('');

  function elDariHTML(html) {
    var t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
        "'": '&#39;' }[c];
    });
  }
  // BAGIAN/EKSPRESI bisa array string, array objek {id/nama}, atau objek map.
  function daftarNama(x) {
    if (Array.isArray(x)) {
      return x.map(function (v) {
        return (v && typeof v === 'object')
          ? (v.id || v.nama || v.name || '') : String(v);
      }).filter(Boolean);
    }
    if (x && typeof x === 'object') return Object.keys(x);
    return [];
  }

  var instancePerEl = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;

  function pasang(el, opsi) {
    if (!el || typeof document === 'undefined') return null;
    opsi = opsi || {};
    if (instancePerEl && instancePerEl.has(el)) {
      var lama = instancePerEl.get(el);
      lama._opsi = opsi;
      if (opsi.karakterAwal) lama.aturKarakter(opsi.karakterAwal);
      return lama;
    }
    if (!document.getElementById('creator2d-style')) {
      var st = document.createElement('style');
      st.id = 'creator2d-style'; st.textContent = CSS;
      document.head.appendChild(st);
    }

    var state = {
      opsi: opsi,
      K: global.Karakter2D || KarakterCadangan,
      asli: !!global.Karakter2D,
      karakter: null,
      ekspresi: 'netral',
      arah: 'depan',
      kotor: false,          // ada perubahan belum disimpan ke library
      tokenGambar: 0,
      cacheGambar: new Map() // svg string -> HTMLImageElement (siap/gagal)
    };

    /* ---------- kerangka ---------- */
    el.classList.add('c2d');
    el.innerHTML = '';
    var akar = elDariHTML(
      '<details open><summary>🎨 Pembuat Karakter 2D</summary>' +
      '<div class="pesan" data-r="banner"></div>' +
      '<canvas class="pratinjau" width="264" height="352"></canvas>' +
      '<div class="seg2" data-r="arah">' +
      '<button data-v="depan" class="on">Depan</button>' +
      '<button data-v="samping">Samping</button>' +
      '<button data-v="belakang">Belakang</button></div>' +
      '<div class="baris2"><label>Ekspresi pratinjau</label>' +
      '<select data-r="ekspresi"></select>' +
      '<button data-r="jadikanBawaan" title="Jadikan ekspresi bawaan">' +
      'Bawaan</button></div>' +
      '<h3>Library</h3><div class="daftar" data-r="daftar"></div>' +
      '<div class="tombol">' +
      '<button data-r="baru">＋ Baru</button>' +
      '<button data-r="duplikat">⧉ Duplikat</button>' +
      '<button data-r="rename">✏️ Rename</button>' +
      '<button data-r="hapus">🗑 Hapus</button>' +
      '<button data-r="simpan">💾 Simpan ke Library</button></div>' +
      '<h3>Edit</h3>' +
      '<div class="baris2"><label>Nama</label>' +
      '<input type="text" data-r="nama"></div>' +
      '<div data-r="slider"></div><div data-r="warna"></div>' +
      '<div data-r="model"></div>' +
      '<h3>Impor / Ekspor</h3>' +
      '<div class="tombol">' +
      '<button data-r="imporBtn">📥 Impor JSON / SVG…</button>' +
      '<button data-r="ekspor">📤 Ekspor character.json</button></div>' +
      '<input type="file" data-r="impor" accept=".json,.svg,' +
      'application/json,image/svg+xml" multiple hidden>' +
      '<p class="pesan">SVG per bagian: nama file menentukan bagian ' +
      '(head.svg, torso.svg, arm_upper.svg, eye.svg, mouth.svg, brow.svg, ' +
      'hair.svg, clothing.svg, accessory.svg). File generik berpasangan ' +
      '(eye.svg) masuk ke kedua sisi (eyeL+eyeR).</p>' +
      '<div class="pesan" data-r="status" aria-live="polite"></div>' +
      '<button class="utama utama2" data-r="pakai">✔ Pakai di naskah' +
      '</button></details>');
    el.appendChild(akar);
    var R = {};
    akar.querySelectorAll('[data-r]').forEach(function (n) {
      R[n.dataset.r] = n;
    });
    var kanvas = akar.querySelector('canvas');

    function status(pesan, galat) {
      R.status.textContent = pesan || '';
      R.status.classList.toggle('galat', !!galat);
    }
    function banner() {
      R.banner.textContent = state.asli ? ''
        : '⏳ Menunggu modul Karakter2D… panel memakai data cadangan ' +
          'sementara dan beralih otomatis begitu modulnya dimuat.';
    }

    /* ---------- akses kontrak Karakter2D (defensif) ---------- */
    function bagianResmi() {
      var b = daftarNama(state.K && state.K.BAGIAN);
      return b.length ? b : BAGIAN_KANONIK.slice();
    }
    function daftarEkspresi() {
      var e = daftarNama(state.K && state.K.EKSPRESI);
      return e.length ? e : EKSPRESI_CADANGAN.slice();
    }
    function pilihanModel(kunci) {
      var K = state.K || {};
      var sumber = (K.MODEL && K.MODEL[kunci]) ||
        (K.OPSI_MODEL && K.OPSI_MODEL[kunci]) ||
        K['MODEL_' + kunci.toUpperCase()] ||
        (kunci === 'mulut' ? K.MULUT : null);
      var list = daftarNama(sumber);
      if (!list.length) list = (MODEL_CADANGAN[kunci] || []).slice();
      var kini = state.karakter && state.karakter.model[kunci];
      if (kini && list.indexOf(kini) < 0) list.unshift(kini);
      return list;
    }
    function presetList() {
      var p = (state.K && state.K.PRESET) || {};
      return Object.keys(p).map(function (id) {
        var v = p[id];
        try { if (typeof v === 'function') v = v(); } catch (e) { v = null; }
        var k = isiDefaultKarakter(v || { id: id, nama: id });
        if (!v || !v.id) k.id = id;
        return k;
      });
    }
    function libraryList() {
      try {
        var list = state.K.muatLibrary && state.K.muatLibrary();
        return (Array.isArray(list) ? list : []).map(isiDefaultKarakter);
      } catch (e) { return []; }
    }
    function simpanLibrary(list) {
      try {
        if (state.K.simpanLibrary) state.K.simpanLibrary(klon(list));
        return true;
      } catch (e) {
        status('Gagal menyimpan library: ' + e.message, true);
        return false;
      }
    }
    function svgUntuk(bagian) {
      var k = state.karakter;
      var fn = state.K && state.K.svgBagian;
      // keadaanWajah kontrak Karakter2D: parameter ekspresi + {arah}.
      var wajah = { ekspresi: state.ekspresi, arah: state.arah };
      try {
        if (state.K.parameterEkspresi) {
          wajah = state.K.parameterEkspresi(state.ekspresi);
          wajah.arah = state.arah;
          wajah.ekspresi = state.ekspresi;
        }
      } catch (e) { /* pakai bentuk sederhana di atas */ }
      if (fn) {
        // svgBagian asli sudah memakai asetSVG user + substitusi
        // placeholder warna {{kulit}} dst., jadi selalu lewat sana dulu.
        try { return fn(bagian, klon(k), wajah) || ''; }
        catch (e1) {
          try { return fn(bagian, klon(k), state.ekspresi) || ''; }
          catch (e2) { /* jatuh ke aset mentah di bawah */ }
        }
      }
      // Bagian di luar BAGIAN resmi / modul belum ada: aset impor mentah.
      if (adalahSVG(k.asetSVG[bagian])) return k.asetSVG[bagian];
      return '';
    }

    /* ---------- pratinjau: komposisi SVG per bagian di canvas ---------- */
    function kategori(bagian) {
      var n = normalKunci(bagian);
      if (/hairback|rambutbelakang/.test(n)) return 'hair_back';
      if (/armupper|upperarm|lenganatas/.test(n)) return 'arm_upper';
      if (/forearm|armlower|lowerarm|lenganbawah/.test(n)) return 'forearm';
      if (/legupper|upperleg|thigh|paha/.test(n)) return 'leg_upper';
      if (/leglower|lowerleg|shin|betis/.test(n)) return 'leg_lower';
      if (/head|kepala/.test(n)) return 'head';
      if (/hair|rambut/.test(n)) return 'hair';
      if (/brow|alis/.test(n)) return 'brow';
      if (/eye|mata/.test(n)) return 'eye';
      if (/mouth|mulut/.test(n)) return 'mouth';
      if (/nose|hidung/.test(n)) return 'nose';
      if (/accessor|aksesori|topi|helm|kacamata|hat|glasses/.test(n)) {
        return 'accessory';
      }
      if (/cloth|pakaian|baju|shirt/.test(n)) return 'clothes';
      if (/pants|celana/.test(n)) return 'pants';
      if (/torso|badan|dada|body/.test(n)) return 'torso';
      if (/hand|tangan/.test(n)) return 'hand';
      if (/foot|feet|sepatu|shoe|kaki/.test(n)) return 'foot';
      if (/arm|lengan/.test(n)) return 'arm_upper';
      if (/leg|tungkai/.test(n)) return 'leg_upper';
      if (/neck|leher/.test(n)) return 'neck';
      return 'lain';
    }
    // Mengembalikan tanda x penonton: +1 kanan, -1 kiri, null generik.
    // Konvensi rig: akhiran L = kiri karakter = kanan penonton.
    function sisiBagian(bagian) {
      var n = String(bagian);
      if (/(L|_l|-l|_kiri|-kiri|Left)$/.test(n)) return 1;
      if (/(R|_r|-r|_kanan|-kanan|Right)$/.test(n)) return -1;
      return null;
    }
    var LAPIS = { hair_back: 0, accessory: 0, leg_upper: 1, leg_lower: 1,
      foot: 2, arm_upper: 3, forearm: 3, hand: 3, torso: 4, pants: 5,
      clothes: 6, neck: 6, head: 7, hair: 8, brow: 9, eye: 9, nose: 9,
      mouth: 9, lain: 6 };
    var WAJAH = { eye: 1, brow: 1, mouth: 1, nose: 1 };

    // Daftar gambar: {bagian, x,y,w,h, putar(rad), cermin, lapis}
    function susunGambar(arah) {
      var k = state.karakter, p = k.proporsi, cx = 132;
      var kepalaW = 98 * p.kepala, kepalaH = 106 * p.kepala;
      var kepalaY = 16, kepalaCY = kepalaY + kepalaH / 2;
      var torsoY = kepalaY + kepalaH - 16;
      var torsoW = 94 * p.lebarBadan, torsoH = 106;
      var pinggulY = torsoY + torsoH - 10;
      var kakiPanjang = 108 * p.panjangKaki;
      var pahaH = kakiPanjang * 0.52, betisH = kakiPanjang * 0.48;
      var bahuY = torsoY + 18, bahuX = torsoW / 2 - 4;
      var lenganAtas = 64 * p.panjangLengan;
      var lenganBawah = 58 * p.panjangLengan;
      var totalH = pinggulY + kakiPanjang + 18;

      var bagianSemua = bagianResmi().slice();
      Object.keys(k.asetSVG).forEach(function (b) {
        if (bagianSemua.indexOf(b) < 0) bagianSemua.push(b);
      });

      var gambar = [];
      function tambah(bagian, kat, x, y, w, h, putar, cermin, geserLapis) {
        gambar.push({ bagian: bagian, kat: kat, x: x, y: y, w: w, h: h,
          putar: putar || 0, cermin: !!cermin,
          lapis: (LAPIS[kat] || 6) + (geserLapis || 0) });
      }
      // Bagian berpasangan: gambar 2x (cermin) kecuali varian bersisi ada.
      function pasangan(bagian, kat, buat) {
        var sisi = sisiBagian(bagian);
        if (sisi) { buat(sisi, false); return; }
        buat(-1, false); buat(1, true);
      }

      bagianSemua.forEach(function (bagian) {
        var kat = kategori(bagian);
        if (arah === 'belakang' && WAJAH[kat]) return;
        switch (kat) {
          case 'hair_back':
            tambah(bagian, kat, cx - kepalaW * 0.56, kepalaY - 4,
              kepalaW * 1.12, kepalaH * 1.25); break;
          case 'head':
            tambah(bagian, kat, cx - kepalaW / 2, kepalaY,
              kepalaW, kepalaH); break;
          case 'hair': {
            var skala = arah === 'belakang' ? 1.06 : 1;
            tambah(bagian, kat, cx - kepalaW * 0.53 * skala,
              kepalaY - kepalaH * 0.04, kepalaW * 1.06 * skala,
              kepalaH * (arah === 'belakang' ? 1.02 : 0.92));
            break;
          }
          case 'eye': case 'brow': {
            var wMata = kepalaW * 0.24;
            // tinggi mengikuti aspek BAGIAN.ukuran resmi (alis sangat pipih)
            var ukMata = state.K.BAGIAN && state.K.BAGIAN[bagian] &&
              state.K.BAGIAN[bagian].ukuran;
            var hMata = ukMata ? wMata * ukMata[1] / ukMata[0]
              : kepalaH * (kat === 'brow' ? 0.08 : 0.2);
            var yMata = kepalaCY - kepalaH * (kat === 'brow' ? 0.16 : 0.02);
            pasangan(bagian, kat, function (tanda, cermin) {
              if (arah === 'samping' && tanda < 0) return; // mata jauh
              var geser = arah === 'samping' ? kepalaW * 0.3 : 0;
              tambah(bagian, kat,
                cx + tanda * kepalaW * 0.21 - wMata / 2 + geser,
                yMata - hMata / 2, wMata, hMata, 0, cermin);
            });
            break;
          }
          case 'nose':
            tambah(bagian, kat,
              cx - kepalaW * 0.07 + (arah === 'samping' ? kepalaW * 0.34 : 0),
              kepalaCY + kepalaH * 0.02, kepalaW * 0.14, kepalaH * 0.18);
            break;
          case 'mouth': {
            var wMulut = kepalaW * 0.3;
            var ukMulut = state.K.BAGIAN && state.K.BAGIAN[bagian] &&
              state.K.BAGIAN[bagian].ukuran;
            tambah(bagian, kat,
              cx - wMulut / 2 + (arah === 'samping' ? kepalaW * 0.3 : 0),
              kepalaCY + kepalaH * 0.16, wMulut,
              ukMulut ? wMulut * ukMulut[1] / ukMulut[0] : kepalaH * 0.18);
            break;
          }
          case 'accessory': // tas/box: sedikit lebih lebar dari torso
            tambah(bagian, kat, cx - torsoW * 0.56, torsoY + 10,
              torsoW * 1.12, torsoH * 0.94);
            break;
          case 'neck':
            tambah(bagian, kat, cx - 14, torsoY - 18, 28, 30); break;
          case 'torso': case 'clothes':
            tambah(bagian, kat, cx - torsoW / 2, torsoY, torsoW, torsoH);
            break;
          case 'pants':
            tambah(bagian, kat, cx - torsoW * 0.46, pinggulY - 16,
              torsoW * 0.92, 52); break;
          case 'arm_upper': case 'forearm': case 'hand': {
            pasangan(bagian, kat, function (tanda, cermin) {
              var jauh = arah === 'samping' && tanda < 0;
              var sudut = tanda * 0.22; // lengan menjauh dari badan
              var sx = cx + tanda * bahuX + (jauh ? -8 : 0);
              var sikuX = sx + Math.sin(sudut) * lenganAtas;
              var sikuY = bahuY + Math.cos(sudut) * lenganAtas;
              var sudut2 = tanda * 0.1;
              var tgnX = sikuX + Math.sin(sudut2) * lenganBawah;
              var tgnY = sikuY + Math.cos(sudut2) * lenganBawah;
              if (kat === 'arm_upper') {
                tambah(bagian, kat, sx - 15, bahuY - 8, 30,
                  lenganAtas + 12, sudut, cermin, jauh ? -2.5 : 0);
              } else if (kat === 'forearm') {
                tambah(bagian, kat, sikuX - 13, sikuY - 6, 26,
                  lenganBawah + 10, sudut2, cermin, jauh ? -2.5 : 0);
              } else {
                tambah(bagian, kat, tgnX - 14, tgnY - 4, 28, 30, 0,
                  cermin, jauh ? -2.5 : 0);
              }
            });
            break;
          }
          case 'leg_upper': case 'leg_lower': case 'foot': {
            pasangan(bagian, kat, function (tanda, cermin) {
              var lx = cx + tanda * torsoW * 0.22;
              if (kat === 'leg_upper') {
                tambah(bagian, kat, lx - 17, pinggulY, 34, pahaH + 8,
                  0, cermin);
              } else if (kat === 'leg_lower') {
                tambah(bagian, kat, lx - 15, pinggulY + pahaH, 30,
                  betisH + 6, 0, cermin);
              } else {
                tambah(bagian, kat, lx - 16, pinggulY + kakiPanjang - 4,
                  42, 22, 0, cermin);
              }
            });
            break;
          }
          default: // bagian tak dikenal: tengah badan, ukuran sedang
            tambah(bagian, kat, cx - 45, torsoY, 90, 110);
        }
      });
      gambar.sort(function (a, b) { return a.lapis - b.lapis; });
      return { gambar: gambar, totalH: totalH, cx: cx };
    }

    function gambarDariSVG(svg) {
      if (state.cacheGambar.has(svg)) {
        return Promise.resolve(state.cacheGambar.get(svg));
      }
      return new Promise(function (selesai) {
        var img = new Image();
        img.onload = function () {
          state.cacheGambar.set(svg, img); selesai(img);
        };
        img.onerror = function () {
          state.cacheGambar.set(svg, null); selesai(null);
        };
        img.src = 'data:image/svg+xml;charset=utf-8,' +
          encodeURIComponent(svg);
      });
    }

    // Gambar pratinjau ke kanvas tujuan; Promise selesai saat semua SVG
    // termuat & tergambar (dipakai juga untuk thumbnail).
    // Karakter aset potongan gambar: pratinjau = thumbnail badan utuh
    // potongan asli (bukan komposisi SVG), supaya creator jujur visual.
    function gambarPratinjauGambar(kanvasTujuan) {
      var k = state.karakter;
      var token = (kanvasTujuan === kanvas) ? ++state.tokenGambar : -1;
      return new Promise(function (selesai) {
        var img = new Image();
        img.onload = function () {
          if (token !== state.tokenGambar && kanvasTujuan === kanvas)
            return selesai();
          var ctx = kanvasTujuan.getContext('2d');
          var W = kanvasTujuan.width, H = kanvasTujuan.height;
          ctx.clearRect(0, 0, W, H);
          ctx.fillStyle = 'rgba(0,0,0,.28)';
          ctx.beginPath();
          ctx.ellipse(W / 2, H - 14 * (H / 352), W * 0.3,
            9 * (H / 352), 0, 0, Math.PI * 2);
          ctx.fill();
          var skala = Math.min(W / img.naturalWidth,
            (H - 24) / img.naturalHeight);
          var w = img.naturalWidth * skala, h = img.naturalHeight * skala;
          ctx.drawImage(img, (W - w) / 2, H - 10 * (H / 352) - h, w, h);
          selesai();
        };
        img.onerror = function () { selesai(); };
        img.src = k.thumbnail;
      });
    }
    function gambarPratinjau(kanvasTujuan, arah) {
      var k0 = state.karakter;
      if (k0 && k0.asetGambar && Object.keys(k0.asetGambar).length &&
          k0.thumbnail)
        return gambarPratinjauGambar(kanvasTujuan);
      // Hanya gambar ke kanvas utama yang membatalkan gambar sebelumnya;
      // thumbnail tidak boleh membatalkan pratinjau yang sedang dimuat.
      var token = (kanvasTujuan === kanvas) ? ++state.tokenGambar : -1;
      var susunan = susunGambar(arah);
      var tugas = susunan.gambar.map(function (g) {
        var svg = svgUntuk(g.bagian);
        if (!adalahSVG(svg)) return Promise.resolve(null);
        return gambarDariSVG(svg).then(function (img) {
          return img ? { g: g, img: img } : null;
        });
      });
      return Promise.all(tugas).then(function (hasil) {
        if (token !== state.tokenGambar && kanvasTujuan === kanvas) return;
        var ctx = kanvasTujuan.getContext('2d');
        var W = kanvasTujuan.width, H = kanvasTujuan.height;
        ctx.clearRect(0, 0, W, H);
        // bayangan tanah
        ctx.fillStyle = 'rgba(0,0,0,.28)';
        ctx.beginPath();
        ctx.ellipse(W / 2, H - 14 * (H / 352), W * 0.3, 9 * (H / 352),
          0, 0, Math.PI * 2);
        ctx.fill();
        var skala = Math.min(W / 264, H / 352) *
          Math.min(1.12, 330 / susunan.totalH);
        ctx.save();
        ctx.translate(W / 2, H - 10 * (H / 352));
        if (arah === 'samping') ctx.scale(0.74, 1); // kompres samping
        ctx.scale(skala, skala);
        ctx.translate(-susunan.cx, -susunan.totalH);
        hasil.forEach(function (h) {
          if (!h) return;
          var g = h.g;
          ctx.save();
          ctx.translate(g.x + g.w / 2, g.y + g.h / 2);
          if (g.putar) ctx.rotate(g.putar);
          if (g.cermin) ctx.scale(-1, 1);
          ctx.drawImage(h.img, -g.w / 2, -g.h / 2, g.w, g.h);
          ctx.restore();
        });
        ctx.restore();
      });
    }
    function segarkanPratinjau() {
      gambarPratinjau(kanvas, state.arah);
    }

    /* ---------- kontrol edit ---------- */
    var SLIDER = [
      ['kepala', 'Ukuran kepala', 0.6, 1.6, 0.01, 'proporsi'],
      ['lebarBadan', 'Lebar badan', 0.6, 1.6, 0.01, 'proporsi'],
      ['panjangLengan', 'Panjang lengan', 0.6, 1.4, 0.01, 'proporsi'],
      ['panjangKaki', 'Panjang kaki', 0.6, 1.4, 0.01, 'proporsi'],
      ['tebal', 'Ketebalan outline', 0, 8, 0.5, 'outline']
    ];
    var WARNA = [
      ['kulit', 'Warna kulit'], ['rambut', 'Warna rambut'],
      ['pakaian', 'Warna pakaian'], ['celana', 'Warna celana'],
      ['aksesori', 'Warna aksesori'], ['outline', 'Warna outline']
    ];
    var MODEL = [
      ['mata', 'Model mata'], ['alis', 'Model alis'], ['mulut', 'Model mulut'],
      ['rambut', 'Model rambut'], ['aksesori', 'Aksesori'],
      ['pakaian', 'Model pakaian'], ['celana', 'Model celana']
    ];
    var kontrol = { slider: {}, warna: {}, model: {} };

    SLIDER.forEach(function (s) {
      var baris = elDariHTML('<div class="baris2"><label>' + s[1] +
        '</label><input type="range" min="' + s[2] + '" max="' + s[3] +
        '" step="' + s[4] + '"><span class="nilai"></span></div>');
      var input = baris.querySelector('input');
      var nilai = baris.querySelector('.nilai');
      input.addEventListener('input', function () {
        state.karakter[s[5]][s[0]] = Number(input.value);
        nilai.textContent = Number(input.value).toFixed(2).replace(/0$/, '');
        tandaiKotor(); segarkanPratinjau();
      });
      kontrol.slider[s[0]] = { input: input, nilai: nilai, grup: s[5] };
      R.slider.appendChild(baris);
    });
    WARNA.forEach(function (w) {
      var baris = elDariHTML('<div class="baris2"><label>' + w[1] +
        '</label><input type="color"></div>');
      var input = baris.querySelector('input');
      input.addEventListener('input', function () {
        state.karakter.warna[w[0]] = input.value;
        if (w[0] === 'outline') state.karakter.outline.warna = input.value;
        tandaiKotor(); segarkanPratinjau();
      });
      kontrol.warna[w[0]] = input;
      R.warna.appendChild(baris);
    });
    MODEL.forEach(function (m) {
      var baris = elDariHTML('<div class="baris2"><label>' + m[1] +
        '</label><select></select></div>');
      var select = baris.querySelector('select');
      select.addEventListener('change', function () {
        state.karakter.model[m[0]] = select.value;
        tandaiKotor(); segarkanPratinjau();
      });
      kontrol.model[m[0]] = select;
      R.model.appendChild(baris);
    });

    function isiSelect(select, daftar, nilai) {
      select.innerHTML = '';
      daftar.forEach(function (v) {
        var o = document.createElement('option');
        o.value = v; o.textContent = v;
        select.appendChild(o);
      });
      if (nilai && daftar.indexOf(nilai) < 0) {
        var o2 = document.createElement('option');
        o2.value = nilai; o2.textContent = nilai;
        select.appendChild(o2);
      }
      select.value = nilai;
    }

    function segarkanKontrol() {
      var k = state.karakter;
      R.nama.value = k.nama;
      Object.keys(kontrol.slider).forEach(function (kunci) {
        var c = kontrol.slider[kunci];
        c.input.value = k[c.grup][kunci];
        c.nilai.textContent =
          Number(k[c.grup][kunci]).toFixed(2).replace(/0$/, '');
      });
      WARNA.forEach(function (w) {
        kontrol.warna[w[0]].value = warnaValid(k.warna[w[0]], '#888888');
      });
      MODEL.forEach(function (m) {
        isiSelect(kontrol.model[m[0]], pilihanModel(m[0]), k.model[m[0]]);
      });
      isiSelect(R.ekspresi, daftarEkspresi(), state.ekspresi);
    }

    /* ---------- library ---------- */
    function tandaiKotor() {
      state.kotor = true;
      segarkanDaftar();
    }
    function segarkanDaftar() {
      var preset = presetList(), library = libraryList();
      R.daftar.innerHTML = '';
      function tombol(k, asal) {
        var b = document.createElement('button');
        if (k.thumbnail) {
          var img = document.createElement('img');
          img.src = k.thumbnail; img.alt = '';
          b.appendChild(img);
        }
        var nama = document.createElement('span');
        nama.textContent = k.nama +
          (state.karakter && k.id === state.karakter.id && state.kotor
            ? ' •' : '');
        b.appendChild(nama);
        var label = document.createElement('span');
        label.className = 'asal'; label.textContent = asal;
        b.appendChild(label);
        if (state.karakter && k.id === state.karakter.id) {
          b.classList.add('on');
        }
        b.addEventListener('click', function () {
          if (state.kotor && state.karakter.id !== k.id &&
              !global.confirm('Perubahan belum disimpan. Pindah karakter ' +
                'dan buang perubahan?')) return;
          aturKarakter(k);
          status('Memuat ' + k.nama + ' (' + asal.toLowerCase() + ').');
        });
        R.daftar.appendChild(b);
      }
      preset.forEach(function (k) { tombol(k, 'Bawaan'); });
      library.forEach(function (k) { tombol(k, 'Library'); });
      if (!preset.length && !library.length) {
        R.daftar.innerHTML = '<p class="pesan">Library kosong.</p>';
      }
    }
    function diLibrary(id) {
      return libraryList().some(function (k) { return k.id === id; });
    }
    function idPreset(id) {
      return presetList().some(function (k) { return k.id === id; });
    }

    function normalEkspresi(nama) {
      try {
        if (state.K.normalisasiEkspresi) {
          return state.K.normalisasiEkspresi(nama);
        }
      } catch (e) { /* pakai apa adanya */ }
      return nama;
    }
    function aturKarakter(data) {
      state.karakter = isiDefaultKarakter(data);
      state.ekspresi = normalEkspresi(state.karakter.ekspresiBawaan);
      state.kotor = false;
      segarkanKontrol(); segarkanDaftar(); segarkanPratinjau();
    }

    function buatThumbnail() {
      var kecil = document.createElement('canvas');
      kecil.width = 88; kecil.height = 117;
      return gambarPratinjau(kecil, 'depan').then(function () {
        try { return kecil.toDataURL('image/png'); }
        catch (e) { return null; }
      });
    }

    /* ---------- aksi ---------- */
    R.nama.addEventListener('input', function () {
      state.karakter.nama = R.nama.value;
      tandaiKotor();
    });
    R.arah.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        state.arah = b.dataset.v;
        R.arah.querySelectorAll('button').forEach(function (x) {
          x.classList.toggle('on', x === b);
        });
        segarkanPratinjau();
      });
    });
    R.ekspresi.addEventListener('change', function () {
      state.ekspresi = R.ekspresi.value;
      segarkanPratinjau();
    });
    R.jadikanBawaan.addEventListener('click', function () {
      state.karakter.ekspresiBawaan = state.ekspresi;
      tandaiKotor();
      status('Ekspresi bawaan: ' + state.ekspresi);
    });
    R.baru.addEventListener('click', function () {
      var k;
      try {
        k = state.K.buatKarakterBaru
          ? state.K.buatKarakterBaru('Karakter Baru')
          : isiDefaultKarakter({ nama: 'Karakter Baru' });
      } catch (e) { k = isiDefaultKarakter({ nama: 'Karakter Baru' }); }
      aturKarakter(k);
      state.kotor = true; segarkanDaftar();
      R.nama.focus(); R.nama.select();
      status('Karakter baru — edit lalu Simpan ke Library.');
    });
    R.duplikat.addEventListener('click', function () {
      var k;
      try {
        var fnDup = state.K.duplikat || state.K.duplikatKarakter;
        k = fnDup ? fnDup(klon(state.karakter))
          : KarakterCadangan.duplikat(state.karakter);
      } catch (e) { k = KarakterCadangan.duplikat(state.karakter); }
      k = isiDefaultKarakter(k);
      if (k.id === state.karakter.id || idPreset(k.id)) k.id = buatId(k.nama);
      if (!/salinan/i.test(k.nama)) k.nama += ' salinan';
      var library = libraryList(); library.push(k);
      if (simpanLibrary(library)) {
        aturKarakter(k);
        status('Duplikat tersimpan: ' + k.nama);
      }
    });
    R.rename.addEventListener('click', function () {
      R.nama.focus(); R.nama.select();
      status('Ubah nama di kolom Nama, lalu Simpan ke Library.');
    });
    R.hapus.addEventListener('click', function () {
      var k = state.karakter;
      if (!diLibrary(k.id)) {
        status(idPreset(k.id)
          ? 'Karakter bawaan tidak bisa dihapus.'
          : 'Karakter ini belum ada di library.', true);
        return;
      }
      if (!global.confirm('Hapus "' + k.nama + '" dari library?')) return;
      var library = libraryList().filter(function (x) {
        return x.id !== k.id;
      });
      if (simpanLibrary(library)) {
        var berikut = library[0] || presetList()[0] ||
          isiDefaultKarakter({ nama: 'Karakter Baru' });
        aturKarakter(berikut);
        status('Terhapus: ' + k.nama);
      }
    });
    R.simpan.addEventListener('click', function () {
      var k = isiDefaultKarakter(state.karakter);
      if (!k.nama.trim()) { status('Nama tidak boleh kosong.', true); return; }
      // Mengedit preset bawaan -> simpan sebagai salinan library baru.
      if (idPreset(k.id) && !diLibrary(k.id)) {
        k.id = buatId(k.nama);
        status('Preset bawaan disimpan sebagai salinan library.');
      }
      buatThumbnail().then(function (thumb) {
        if (thumb) k.thumbnail = thumb;
        var library = libraryList();
        var i = library.findIndex(function (x) { return x.id === k.id; });
        if (i >= 0) library[i] = k; else library.push(k);
        if (simpanLibrary(library)) {
          state.karakter = k; state.kotor = false;
          segarkanDaftar();
          status('Tersimpan ke library: ' + k.nama +
            ' (' + ringkasKarakter(k).jumlahAset + ' aset SVG custom).');
        }
      });
    });
    R.pakai.addEventListener('click', function () {
      var data = klon(isiDefaultKarakter(state.karakter));
      var s = storageAman();
      try { if (s) s.setItem(KUNCI_TERPILIH, JSON.stringify(data)); }
      catch (e) { /* storage penuh: abaikan */ }
      if (state.opsi && typeof state.opsi.onPakai === 'function') {
        try { state.opsi.onPakai(klon(data)); }
        catch (e) { status('onPakai gagal: ' + e.message, true); return; }
      } else {
        el.dispatchEvent(new CustomEvent('creator2d:pakai',
          { detail: klon(data), bubbles: true }));
      }
      status('Dipakai di naskah: ' + data.nama);
    });

    /* ---------- impor / ekspor ---------- */
    R.imporBtn.addEventListener('click', function () { R.impor.click(); });
    R.impor.addEventListener('change', function () {
      var berkas = Array.prototype.slice.call(R.impor.files || []);
      R.impor.value = '';
      if (!berkas.length) return;
      var baca = berkas.map(function (f) {
        return f.text().then(function (text) {
          return { name: f.name, text: text };
        }, function () { return { name: f.name, text: '' }; });
      });
      Promise.all(baca).then(function (daftar) {
        var json = daftar.filter(function (f) {
          return /\.json$/i.test(f.name);
        });
        var svg = daftar.filter(function (f) {
          return !/\.json$/i.test(f.name);
        });
        var catatan = [];
        if (json.length) {
          try {
            var data = JSON.parse(json[0].text);
            if (Array.isArray(data)) data = data[0];
            if (data && data.karakter) data = data.karakter;
            var valid = true;
            try {
              var v = state.K.validasiKarakter &&
                state.K.validasiKarakter(data);
              if (v === false) valid = false;
              if (v && (v.sah === false || v.ok === false)) {
                var galat = v.error || v.galat || v.errors || [];
                if (v.karakter) {
                  // tetap muat hasil normalisasi terbaik + beri tahu galatnya
                  data = v.karakter;
                  catatan.push('⚠ validasi: ' +
                    (galat.join(', ') || 'tidak valid') +
                    ' (dimuat versi ternormalisasi)');
                } else {
                  valid = false;
                  catatan.push('validasi: ' +
                    (galat.join(', ') || 'tidak valid'));
                }
              } else if (v && v.karakter) {
                data = v.karakter;
              }
            } catch (e) { valid = false; catatan.push(e.message); }
            if (valid && data && typeof data === 'object') {
              aturKarakter(data);
              state.kotor = true; segarkanDaftar();
              catatan.push('karakter "' + state.karakter.nama +
                '" dimuat dari ' + json[0].name);
            } else if (valid) {
              catatan.push(json[0].name + ': isi bukan data karakter');
            }
            if (json.length > 1) {
              catatan.push('JSON lain diabaikan: ' +
                json.slice(1).map(function (f) { return f.name; }).join(', '));
            }
          } catch (e) {
            catatan.push(json[0].name + ' gagal dibaca: ' + e.message);
          }
        }
        if (svg.length) {
          var hasil = gabungImporSVG(state.karakter, svg, bagianResmi());
          state.karakter = hasil.karakter;
          state.kotor = true;
          hasil.diterima.forEach(function (d) {
            catatan.push('✔ ' + d.name + ' → bagian ' + d.bagian);
          });
          hasil.dilewati.forEach(function (d) {
            catatan.push('✘ ' + d.name + ' dilewati (' + d.alasan + ')');
          });
          segarkanKontrol(); segarkanDaftar();
        }
        segarkanPratinjau();
        status(catatan.join('\n') || 'Tidak ada berkas yang diproses.',
          catatan.some(function (c) { return c.indexOf('✘') === 0; }));
      });
    });
    R.ekspor.addEventListener('click', function () {
      var data = isiDefaultKarakter(state.karakter);
      var blob = new Blob([JSON.stringify(data, null, 2)],
        { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'karakter-' + (data.id || 'baru') + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      status('Diekspor: ' + a.download + ' (termasuk ' +
        ringkasKarakter(data).jumlahAset + ' aset SVG).');
    });

    /* ---------- inisialisasi & tunggu Karakter2D ---------- */
    var awal = (opsi && opsi.karakterAwal) || null;
    if (!awal) {
      var s0 = storageAman();
      try {
        var tersimpan = s0 && s0.getItem(KUNCI_TERPILIH);
        if (tersimpan) awal = JSON.parse(tersimpan);
      } catch (e) { awal = null; }
    }
    if (!awal) awal = presetList()[0] || isiDefaultKarakter({});
    banner();
    aturKarakter(awal);

    var percobaan = 0;
    var pewaktu = null;
    if (!state.asli) {
      pewaktu = setInterval(function () {
        percobaan++;
        if (global.Karakter2D) {
          clearInterval(pewaktu); pewaktu = null;
          // Gabungkan library mode cadangan ke library asli (id baru saja).
          var cadangan = KarakterCadangan.muatLibrary();
          state.K = global.Karakter2D; state.asli = true;
          if (cadangan.length) {
            var library = libraryList();
            var ada = {};
            library.forEach(function (k) { ada[k.id] = 1; });
            var tambahan = cadangan.filter(function (k) {
              return k && !ada[k.id];
            });
            if (tambahan.length) simpanLibrary(library.concat(tambahan));
          }
          state.ekspresi = normalEkspresi(state.ekspresi);
          banner(); segarkanKontrol(); segarkanDaftar();
          segarkanPratinjau();
          status('Modul Karakter2D terhubung.');
        } else if (percobaan >= 200) { // ±60 detik: tetap mode cadangan
          clearInterval(pewaktu); pewaktu = null;
          R.banner.textContent = '⚠ Modul Karakter2D tidak ditemukan — ' +
            'panel berjalan dengan data cadangan internal.';
        }
      }, 300);
    }

    var api = {
      _opsi: opsi,
      hancurkan: function () {
        if (pewaktu) clearInterval(pewaktu);
        if (instancePerEl) instancePerEl.delete(el);
        el.innerHTML = ''; el.classList.remove('c2d');
      },
      dapatKarakter: function () {
        return klon(isiDefaultKarakter(state.karakter));
      },
      aturKarakter: aturKarakter,
      segarkan: function () {
        segarkanKontrol(); segarkanDaftar(); segarkanPratinjau();
      }
    };
    // Callback dibaca dari api._opsi agar pasang() ulang bisa menggantinya.
    Object.defineProperty(state, 'opsi', {
      get: function () { return api._opsi; }
    });
    if (instancePerEl) instancePerEl.set(el, api);
    return api;
  }

  var Creator2D = {
    pasang: pasang,
    namaFileKeBagian: namaFileKeBagian,
    gabungImporSVG: gabungImporSVG,
    ringkasKarakter: ringkasKarakter,
    isiDefaultKarakter: isiDefaultKarakter,
    sanitasiSVG: sanitasiSVG,
    BAGIAN_KANONIK: BAGIAN_KANONIK,
    EKSPRESI_CADANGAN: EKSPRESI_CADANGAN,
    MODEL_CADANGAN: MODEL_CADANGAN,
    KUNCI_TERPILIH: KUNCI_TERPILIH
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Creator2D;
  }
  global.Creator2D = Creator2D;

  // Auto-pasang bila parent menyediakan <div id="creator2d"></div>.
  if (typeof document !== 'undefined') {
    var autoPasang = function () {
      var el = document.getElementById('creator2d');
      if (el) pasang(el, {});
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', autoPasang);
    } else {
      autoPasang();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
