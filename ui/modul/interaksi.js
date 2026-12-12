/*
 * Interaksi — registri objek interaktif, fisika objek dinamis, IK tangan,
 * persistent scene state, scene inspector, dan multi-character blocking
 * untuk Maker Animasi Kampung.
 *
 * Murni matematika, TANPA dependency THREE, deterministik penuh:
 * tidak ada Math.random / Date.now — waktu selalu diberikan pemanggil
 * (parameter `waktu` dalam detik), sehingga render ulang = hasil sama.
 *
 * Pakai:
 *   Node   : const Interaksi = require('./ui/modul/interaksi.js')
 *   Browser: window.Interaksi (muat file ini sebelum app.js)
 *
 * Konvensi koordinat (sama dengan Fisik): satuan dunia, Y ke atas,
 * karakter menghadap +Z saat hadap=0, hadap radian searah jarum jam
 * dilihat dari atas (vektor hadap = [sin(hadap), 0, cos(hadap)]).
 * Posisi objek diterima sebagai {x,y,z} atau [x,y,z].
 * Posisi pemeran di naskah adalah [x,z] (y opsional terpisah) — inspector
 * memahami format itu; API registri memakai {x,y,z}.
 *
 * Ada satu registri bawaan (singleton) yang diekspos langsung di modul,
 * dan pabrik buatRegistri() untuk registri terpisah (mis. per adegan/uji).
 */
(function (global) {
  'use strict';

  const VERSI = 1;
  const GRAVITASI = 9.8;              // m/dtk^2, arah -Y
  // Proporsi karakter blok, selaras Fisik.DIM (tinggi 2.6).
  const DIM = {
    tinggi: 2.6, bahuY: 2.11, lenganAtas: 0.4875, lenganBawah: 0.4875,
    jangkauan: 0.975, radiusBadan: 0.34, lebarBahu: 0.62,
  };
  const JENIS_FISIKA = ['statis', 'kinematik', 'dinamis'];
  // Properti generik yang dikenal renderer (lihat modul/properti.js) —
  // inspector tidak menuntutnya terdaftar sebagai objek berkoordinat.
  const PROPERTI_DIKENAL = ['cangkir', 'piring', 'sapu', 'pel', 'ember',
    'wajan', 'kardus', 'hp', 'buku', 'pensil', 'uang', 'timbangan', 'pisau',
    'kain', 'gembor', 'mangkuk-pakan', 'kentongan', 'payung', 'tas',
    'senter', 'bola', 'motor', 'sepeda', 'gerobak', 'gelas', 'kaleng',
    'kursi', 'meja', 'pintu', 'laci'];
  const MENGELINDING = ['bola', 'kaleng', 'ember', 'kentongan'];

  // ---------- util vektor / angka ----------
  const jepit = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const halus = t => { t = jepit(t, 0, 1); return t * t * (3 - 2 * t); };
  const angka = (v, bawaan) => (typeof v === 'number' && isFinite(v) ? v : bawaan);
  const salin = o => (o == null ? o : JSON.parse(JSON.stringify(o)));

  // {x,y,z} | [x,y,z] | [x,z] (bila opsi.xz) -> {x,y,z}
  function vec(v, bawaan, xz) {
    const b = bawaan || { x: 0, y: 0, z: 0 };
    if (Array.isArray(v)) {
      if (xz && v.length === 2) return { x: angka(v[0], b.x), y: b.y, z: angka(v[1], b.z) };
      return { x: angka(v[0], b.x), y: angka(v[1], b.y), z: angka(v[2], b.z) };
    }
    if (v && typeof v === 'object')
      return { x: angka(v.x, b.x), y: angka(v.y, b.y), z: angka(v.z, b.z) };
    return { x: b.x, y: b.y, z: b.z };
  }
  const tambah = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
  const kurang = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const kali = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const silang = (a, b) => ({
    x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x,
  });
  const panjang = a => Math.sqrt(dot(a, a));
  function normal(a, bawaan) {
    const p = panjang(a);
    if (p < 1e-9) return bawaan ? { x: bawaan.x, y: bawaan.y, z: bawaan.z } : { x: 0, y: 0, z: 1 };
    return kali(a, 1 / p);
  }
  const jarak = (a, b) => panjang(kurang(a, b));
  // Putar vektor mengelilingi sumbu Y (yaw), radian.
  function putarY(v, sudut) {
    const c = Math.cos(sudut), s = Math.sin(sudut);
    return { x: v.x * c + v.z * s, y: v.y, z: -v.x * s + v.z * c };
  }
  // Rotasi Euler XYZ sederhana (cukup untuk offset anchor tangan).
  function putarEuler(v, r) {
    let { x, y, z } = v, c, s, t;
    if (r.x) { c = Math.cos(r.x); s = Math.sin(r.x); t = y * c - z * s; z = y * s + z * c; y = t; }
    if (r.y) { c = Math.cos(r.y); s = Math.sin(r.y); t = x * c + z * s; z = -x * s + z * c; x = t; }
    if (r.z) { c = Math.cos(r.z); s = Math.sin(r.z); t = x * c - y * s; y = x * s + y * c; x = t; }
    return { x, y, z };
  }
  function rotasiDari(v) {
    if (typeof v === 'number') return { x: 0, y: v, z: 0 };
    return vec(v, { x: 0, y: 0, z: 0 });
  }
  function ukuranDari(v, jenis) {
    const bawaan = UKURAN_BAWAAN[jenis] || { x: 0.4, y: 0.4, z: 0.4 };
    if (typeof v === 'number') return { x: v, y: v, z: v };
    const u = vec(v, bawaan);
    return { x: Math.max(0.01, u.x), y: Math.max(0.01, u.y), z: Math.max(0.01, u.z) };
  }
  const UKURAN_BAWAAN = {
    pintu: { x: 1.0, y: 2.2, z: 0.08 }, kursi: { x: 0.55, y: 0.95, z: 0.55 },
    meja: { x: 1.4, y: 0.85, z: 0.9 }, gelas: { x: 0.14, y: 0.2, z: 0.14 },
    cangkir: { x: 0.16, y: 0.14, z: 0.16 }, bola: { x: 0.36, y: 0.36, z: 0.36 },
    kaleng: { x: 0.16, y: 0.24, z: 0.16 }, sapu: { x: 0.3, y: 1.6, z: 0.3 },
    payung: { x: 1.5, y: 1.1, z: 1.5 }, laci: { x: 0.7, y: 0.35, z: 0.55 },
    buku: { x: 0.35, y: 0.06, z: 0.5 }, kardus: { x: 0.7, y: 0.6, z: 0.7 },
  };
  // Titik interaksi lokal bawaan (offset dari pos, sebelum rotasi objek).
  // pintu: pos = engsel, daun membentang +X lokal, gagang di ujung daun.
  function titikBawaan(jenis, ukuran) {
    switch (jenis) {
      case 'pintu': return { x: ukuran.x * 0.88, y: 1.05, z: 0 };
      case 'kursi': return { x: 0, y: ukuran.y * 0.5, z: 0 };       // permukaan duduk
      case 'meja': return { x: 0, y: ukuran.y / 2, z: ukuran.z / 2 }; // tepi depan atas
      case 'laci': return { x: 0, y: 0, z: ukuran.z / 2 };           // tarikan depan
      case 'sapu': return { x: 0, y: ukuran.y * 0.28, z: 0 };        // gagang atas
      case 'payung': return { x: 0, y: -ukuran.y * 0.42, z: 0 };     // gagang bawah
      default: return { x: 0, y: 0, z: 0 };
    }
  }

  // ---------- normalisasi definisi objek ----------
  function normalisasiObjek(def) {
    if (!def || typeof def !== 'object') throw new Error('daftarObjek: definisi harus objek');
    if (!def.id) throw new Error('daftarObjek: id wajib');
    const jenis = def.jenis || 'objek';
    const ukuran = ukuranDari(def.ukuran, jenis);
    const fis = def.fisika || {};
    const jenisFisika = JENIS_FISIKA.includes(fis.jenis) ? fis.jenis
      : (['pintu', 'meja', 'laci'].includes(jenis) ? 'kinematik' : 'dinamis');
    const col = def.collider || {};
    const setengah = col.setengah ? vec(col.setengah, kali(ukuran, 0.5))
      : (typeof col.radius === 'number'
        ? { x: col.radius, y: col.radius, z: col.radius }
        : kali(ukuran, 0.5));
    return {
      id: String(def.id), jenis,
      pos: vec(def.pos),
      rotasi: rotasiDari(def.rotasi),
      ukuran,
      collider: {
        jenis: col.jenis || (MENGELINDING.includes(jenis) ? 'bola' : 'aabb'),
        setengah,
        radius: angka(col.radius, Math.max(setengah.x, setengah.z)),
      },
      // offset lokal dari pos (ikut rotasi objek); lihat titikInteraksiDunia()
      titikInteraksi: def.titikInteraksi != null
        ? vec(def.titikInteraksi) : titikBawaan(jenis, ukuran),
      status: def.status || (jenis === 'pintu' || jenis === 'laci' || jenis === 'payung'
        ? 'tertutup' : 'bebas'),
      fisika: {
        jenis: jenisFisika,
        massa: Math.max(0.001, angka(fis.massa, 1)),
        kecepatan: vec(fis.kecepatan),
        kecepatanSudut: vec(fis.kecepatanSudut),
        pantulan: jepit(angka(fis.pantulan,
          jenis === 'bola' ? 0.55 : jenis === 'kaleng' ? 0.35 : 0.18), 0, 0.95),
        gesekan: jepit(angka(fis.gesekan, MENGELINDING.includes(jenis) ? 0.25 : 0.6), 0, 2),
        hambatanUdara: Math.max(0, angka(fis.hambatanUdara, 0.02)),
        tidur: false,
      },
      // anchor pegangan: null | 'tanganKanan' | {pemeran,tangan,offset,rotasi}
      anchor: def.anchor != null ? salin(def.anchor) : null,
      dipegangOleh: def.dipegangOleh || null,
      tangan: def.tangan || null,            // 'kiri' | 'kanan'
      // bukaan 0..1 untuk pintu/laci/payung; sudut pintu = bukaan*sudutMaks
      bukaan: jepit(angka(def.bukaan, def.status === 'terbuka' ? 1 : 0), 0, 1),
      sudutMaks: angka(def.sudutMaks, jenis === 'pintu' ? Math.PI * 0.62 : 1),
      animasi: null,                          // {dari,ke,mulai,durasi} deterministik
      didudukiOleh: def.didudukiOleh || null,
      ekstra: def.ekstra ? salin(def.ekstra) : {},
    };
  }
  // AABB dunia (tanpa rotasi; pintu memakai daun yang sudah berputar kasar
  // lewat kotak pembungkus engsel->ujung daun).
  function aabbObjek(o) {
    if (o.jenis === 'pintu') {
      const ujung = ujungPintu(o);
      const t = 0.06;
      return {
        min: { x: Math.min(o.pos.x, ujung.x) - t, y: o.pos.y, z: Math.min(o.pos.z, ujung.z) - t },
        max: { x: Math.max(o.pos.x, ujung.x) + t, y: o.pos.y + o.ukuran.y, z: Math.max(o.pos.z, ujung.z) + t },
      };
    }
    const h = o.collider.setengah;
    const geser = o.jenis === 'laci' ? putarY({ x: 0, y: 0, z: o.bukaan * o.ukuran.z * 0.8 }, o.rotasi.y)
      : { x: 0, y: 0, z: 0 };
    const c = tambah(o.pos, geser);
    // kotak berputar yaw: setengah ekstensi dunia membesar sesuai |cos|/|sin|
    const cy = Math.abs(Math.cos(o.rotasi.y)), sy = Math.abs(Math.sin(o.rotasi.y));
    const hx = h.x * cy + h.z * sy, hz = h.x * sy + h.z * cy;
    return {
      min: { x: c.x - hx, y: c.y - h.y, z: c.z - hz },
      max: { x: c.x + hx, y: c.y + h.y, z: c.z + hz },
    };
  }
  function sudutPintu(o) { return o.bukaan * o.sudutMaks; }
  function ujungPintu(o) {
    const arah = putarY({ x: o.ukuran.x, y: 0, z: 0 }, o.rotasi.y + sudutPintu(o));
    return { x: o.pos.x + arah.x, y: o.pos.y, z: o.pos.z + arah.z };
  }
  // Titik interaksi di koordinat dunia (mengikuti rotasi + bukaan pintu/laci).
  function titikInteraksiDunia(o) {
    if (o.jenis === 'pintu') {
      const lokal = { x: o.titikInteraksi.x, y: 0, z: o.titikInteraksi.z };
      const r = putarY(lokal, o.rotasi.y + sudutPintu(o));
      return { x: o.pos.x + r.x, y: o.pos.y + o.titikInteraksi.y, z: o.pos.z + r.z };
    }
    const geser = o.jenis === 'laci'
      ? putarY({ x: 0, y: 0, z: o.bukaan * o.ukuran.z * 0.8 }, o.rotasi.y)
      : { x: 0, y: 0, z: 0 };
    return tambah(tambah(o.pos, geser), putarEuler(o.titikInteraksi, o.rotasi));
  }
  // Bukaan pada waktu tertentu tanpa mengubah state (deterministik).
  function bukaanPada(o, waktu) {
    if (!o.animasi || waktu == null) return o.bukaan;
    const a = o.animasi;
    const p = a.durasi > 0 ? jepit((waktu - a.mulai) / a.durasi, 0, 1) : 1;
    return lerp(a.dari, a.ke, halus(p));
  }

  // ---------- IK dua tulang ----------
  /*
   * ikDuaTulang(akar, target, panjang1, panjang2, opsi?)
   *   akar/target : {x,y,z} (z boleh 0 untuk bidang 2D)
   *   opsi.pole   : arah siku menekuk (vektor); bawaan ke bawah-belakang
   *                 relatif arah akar->target.
   * Balikan: { sudutBahu, sudutSiku, siku, ujung, tercapai, jarak,
   *            jarakMaks, kekurangan }
   *   sudutBahu = sudut tulang atas terhadap vektor akar->target (rad, >=0)
   *   sudutSiku = tekukan siku (0 = lurus penuh, membesar saat menekuk)
   *   ujung     = posisi ujung tangan hasil IK (target terjepit jangkauan)
   */
  function ikDuaTulang(akar, target, panjang1, panjang2, opsi) {
    const o = opsi || {};
    const a = vec(akar), t = vec(target);
    const L1 = Math.max(0.001, angka(panjang1, DIM.lenganAtas));
    const L2 = Math.max(0.001, angka(panjang2, DIM.lenganBawah));
    const ke = kurang(t, a);
    const dMentah = panjang(ke);
    const arah = normal(ke, { x: 0, y: 0, z: 1 });
    const dMaks = L1 + L2, dMin = Math.abs(L1 - L2) + 1e-6;
    const d = jepit(dMentah, dMin, dMaks - 1e-9);
    const cosBahu = jepit((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    const sudutBahu = Math.acos(cosBahu);
    const cosSikuDalam = jepit((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);
    const sudutSiku = Math.PI - Math.acos(cosSikuDalam);
    // bidang tekukan: komponen pole yang tegak lurus arah
    let pole = o.pole ? vec(o.pole) : { x: 0, y: -1, z: -0.35 };
    pole = kurang(pole, kali(arah, dot(pole, arah)));
    if (panjang(pole) < 1e-6) pole = kurang({ x: 0, y: 0, z: -1 }, kali(arah, -arah.z));
    pole = normal(pole, { x: 0, y: -1, z: 0 });
    const siku = tambah(a, tambah(kali(arah, L1 * cosBahu),
      kali(pole, L1 * Math.sin(sudutBahu))));
    const ujung = tambah(a, kali(arah, d));
    return {
      sudutBahu, sudutSiku, siku, ujung,
      tercapai: dMentah <= dMaks + 1e-9 && dMentah >= Math.abs(L1 - L2) - 1e-9,
      jarak: dMentah, jarakMaks: dMaks,
      kekurangan: Math.max(0, dMentah - dMaks),
    };
  }
  function cekJangkauan(akar, target, panjang1, panjang2) {
    const ik = ikDuaTulang(akar, target, panjang1, panjang2);
    return {
      tercapai: ik.tercapai, jarak: ik.jarak, jarakMaks: ik.jarakMaks,
      sisa: ik.jarakMaks - ik.jarak, kekurangan: ik.kekurangan,
    };
  }
  // Bahu pemeran dari pos kaki + hadap: sisi -1 kiri(+X lokal), +1 kanan.
  function posisiBahu(pemeran, sisi) {
    const pos = vec(pemeran.pos || pemeran.posisi, { x: 0, y: 0, z: 0 },
      Array.isArray(pemeran.posisi));
    const hadap = angka(pemeran.hadap, 0);
    const samping = putarY({ x: (sisi < 0 ? 1 : -1) * DIM.lebarBahu / 2, y: 0, z: 0 }, hadap);
    return { x: pos.x + samping.x, y: pos.y + angka(pemeran.bahuY, DIM.bahuY), z: pos.z + samping.z };
  }

  /*
   * targetTangan(aksi, konteks) — target tangan dari koordinat objek nyata.
   * aksi: 'ambil' | 'sentuh-meja' | 'pegang-gelas' | 'buka-pintu' |
   *       'dua-tangan' | 'jabat-tangan' | 'menunjuk' | 'bersandar'
   * konteks: { objek (record/definisi) atau objekId (perlu registri lewat
   *   konteks.registri), pemeran {pos,hadap}, pemeranLain, tangan
   *   'kiri'|'kanan', bahu (override), titik (untuk menunjuk), waktu,
   *   panjang1, panjang2 }
   * Balikan: { aksi, target, ik, tercapai } — untuk 'dua-tangan':
   *   { aksi, kiri:{target,ik,tercapai}, kanan:{...}, tercapai }.
   */
  function targetTangan(aksi, konteks) {
    const k = konteks || {};
    const pemeran = k.pemeran || { pos: { x: 0, y: 0, z: 0 }, hadap: 0 };
    const sisi = k.tangan === 'kiri' ? -1 : 1;
    const bahu = k.bahu ? vec(k.bahu) : posisiBahu(pemeran, sisi);
    const L1 = angka(k.panjang1, DIM.lenganAtas), L2 = angka(k.panjang2, DIM.lenganBawah);
    let obj = k.objek || null;
    if (!obj && k.objekId && k.registri) obj = k.registri.objek(k.objekId);
    if (obj && !obj.collider) obj = normalisasiObjek(obj);
    const hasil = target => {
      const ik = ikDuaTulang(bahu, target, L1, L2, { pole: k.pole });
      return { aksi, target, ik, tercapai: ik.tercapai, bahu };
    };
    if (aksi === 'jabat-tangan') {
      const lain = k.pemeranLain || { pos: { x: 0, y: 0, z: 1.2 }, hadap: Math.PI };
      const tanganLain = k.tanganLain ? vec(k.tanganLain)
        : posisiBahu(lain, -sisi);
      const tengah = kali(tambah(bahu, tanganLain), 0.5);
      tengah.y = Math.min(bahu.y, tanganLain.y) - 0.28;   // setinggi pinggang-dada
      return hasil(tengah);
    }
    if (aksi === 'menunjuk') {
      const tujuan = k.titik ? vec(k.titik)
        : obj ? titikInteraksiDunia(obj) : tambah(bahu, { x: 0, y: 0, z: 3 });
      const arah = normal(kurang(tujuan, bahu));
      // tangan menunjuk tidak perlu menyentuh: 95% jangkauan ke arah tujuan
      return hasil(tambah(bahu, kali(arah, (L1 + L2) * 0.95)));
    }
    if (!obj) return { aksi, target: null, ik: null, tercapai: false,
      alasan: 'objek tidak diberikan/tidak ditemukan' };
    const posPemeran = vec(pemeran.pos || pemeran.posisi, { x: 0, y: 0, z: 0 },
      Array.isArray(pemeran.posisi));
    switch (aksi) {
      case 'ambil':
      case 'buka-pintu':
        return hasil(titikInteraksiDunia(obj));
      case 'sentuh-meja': {
        // titik di permukaan atas meja, terjepit ke dalam tapak meja,
        // sedekat mungkin ke pemeran
        const lokal = putarY(kurang(posPemeran, obj.pos), -obj.rotasi.y);
        const px = jepit(lokal.x, -obj.ukuran.x / 2 + 0.08, obj.ukuran.x / 2 - 0.08);
        const pz = jepit(lokal.z, -obj.ukuran.z / 2 + 0.08, obj.ukuran.z / 2 - 0.08);
        const r = putarY({ x: px, y: 0, z: pz }, obj.rotasi.y);
        return hasil({ x: obj.pos.x + r.x, y: obj.pos.y + obj.ukuran.y / 2, z: obj.pos.z + r.z });
      }
      case 'pegang-gelas': {
        // sisi gelas yang menghadap pemeran, setinggi tengah gelas
        const arah = normal({ x: posPemeran.x - obj.pos.x, y: 0, z: posPemeran.z - obj.pos.z });
        const r = Math.max(obj.ukuran.x, obj.ukuran.z) / 2;
        return hasil({ x: obj.pos.x + arah.x * r, y: obj.pos.y, z: obj.pos.z + arah.z * r });
      }
      case 'bersandar': {
        // telapak di permukaan objek setinggi bahu-0.15, sisi terdekat
        const bb = aabbObjek(obj);
        const px = jepit(posPemeran.x, bb.min.x, bb.max.x);
        const pz = jepit(posPemeran.z, bb.min.z, bb.max.z);
        const y = jepit(bahu.y - 0.15, bb.min.y + 0.1, bb.max.y - 0.05);
        return hasil({ x: px, y, z: pz });
      }
      case 'dua-tangan': {
        const setengahLebar = Math.max(0.12, obj.ukuran.x / 2);
        const buat = sisiTangan => {
          const b = posisiBahu(pemeran, sisiTangan);
          const lokal = { x: (sisiTangan < 0 ? 1 : -1) * setengahLebar, y: 0, z: 0 };
          const r = putarY(lokal, obj.rotasi.y);
          const target = { x: obj.pos.x + r.x, y: obj.pos.y, z: obj.pos.z + r.z };
          const ik = ikDuaTulang(b, target, L1, L2, { pole: k.pole });
          return { target, ik, tercapai: ik.tercapai, bahu: b };
        };
        const kiri = buat(-1), kanan = buat(1);
        return { aksi, kiri, kanan, tercapai: kiri.tercapai && kanan.tercapai };
      }
      default:
        return { aksi, target: null, ik: null, tercapai: false,
          alasan: 'aksi target tangan tidak dikenal: ' + aksi };
    }
  }

  // ---------- multi-character blocking ----------
  /*
   * formasiPercakapan(pusat, jumlah, opsi?) -> [{pos, hadap, hadapDerajat}]
   * Lingkaran mengelilingi pusat, semua menghadap pusat. opsi: jarak
   * (radius, bawaan menyesuaikan jumlah agar antarorang >= ~1.1),
   * sudutAwal (rad), y.
   */
  function formasiPercakapan(pusat, jumlah, opsi) {
    const o = opsi || {};
    const c = vec(pusat, { x: 0, y: 0, z: 0 }, Array.isArray(pusat) && pusat.length === 2);
    const n = Math.max(1, Math.floor(angka(jumlah, 2)));
    if (n === 1) return [{ pos: { x: c.x, y: angka(o.y, c.y), z: c.z },
      hadap: angka(o.sudutAwal, 0), hadapDerajat: angka(o.sudutAwal, 0) * 180 / Math.PI }];
    const radius = angka(o.jarak, Math.max(0.75, 1.15 / (2 * Math.sin(Math.PI / n))));
    const awal = angka(o.sudutAwal, 0);
    const hasil = [];
    for (let i = 0; i < n; i++) {
      const sudut = awal + (i / n) * Math.PI * 2;
      const pos = { x: c.x + Math.sin(sudut) * radius, y: angka(o.y, c.y),
        z: c.z + Math.cos(sudut) * radius };
      const hadap = Math.atan2(c.x - pos.x, c.z - pos.z);
      hasil.push({ pos, hadap, hadapDerajat: hadap * 180 / Math.PI });
    }
    return hasil;
  }
  /*
   * hindari(posisiDaftar, opsi?) — pemisahan antarorang (XZ), deterministik.
   * Masukan: [{id?,pos}|{id?,x,y,z}|[x,z]]; balikan array baru
   * [{id?, x, y, z}] dengan jarak antar pasangan >= jarakMin (bila tercapai
   * dalam iterasi). opsi: jarakMin (0.85), iterasi (24).
   */
  function hindari(posisiDaftar, opsi) {
    const o = opsi || {};
    const jarakMin = angka(o.jarakMin, 0.85);
    const iterasi = Math.max(1, Math.floor(angka(o.iterasi, 24)));
    const titik = (posisiDaftar || []).map((p, i) => {
      const v = p && p.pos ? vec(p.pos, { x: 0, y: 0, z: 0 },
          Array.isArray(p.pos) && p.pos.length === 2)
        : vec(p, { x: 0, y: 0, z: 0 }, Array.isArray(p) && p.length === 2);
      return { id: p && p.id != null ? p.id : undefined, x: v.x, y: v.y, z: v.z, i };
    });
    for (let it = 0; it < iterasi; it++) {
      let bergerak = false;
      for (let i = 0; i < titik.length; i++) {
        for (let j = i + 1; j < titik.length; j++) {
          const a = titik[i], b = titik[j];
          let dx = b.x - a.x, dz = b.z - a.z;
          let d = Math.sqrt(dx * dx + dz * dz);
          if (d >= jarakMin) continue;
          if (d < 1e-9) { // berimpit: arah deterministik dari indeks pasangan
            const sudut = (i * 7 + j * 13) * 2.399963; // golden angle
            dx = Math.sin(sudut); dz = Math.cos(sudut); d = 1;
          }
          const dorong = (jarakMin - Math.min(d, jarakMin)) / 2 / d;
          a.x -= dx * dorong; a.z -= dz * dorong;
          b.x += dx * dorong; b.z += dz * dorong;
          bergerak = true;
        }
      }
      if (!bergerak) break;
    }
    return titik.map(t => {
      const r = { x: t.x, y: t.y, z: t.z };
      if (t.id !== undefined) r.id = t.id;
      return r;
    });
  }

  // ---------- penghalang AABB (fisika + inspector) ----------
  // Bentuk diterima: {min,max} | {pos,ukuran} | {x,z,lebar,kedalaman,tinggi,y}
  function aabbPenghalang(p) {
    if (!p) return null;
    if (p.min && p.max) return { min: vec(p.min), max: vec(p.max) };
    if (p.pos || p.ukuran) {
      const c = vec(p.pos), u = ukuranDari(p.ukuran, p.jenis);
      return { min: { x: c.x - u.x / 2, y: c.y - u.y / 2, z: c.z - u.z / 2 },
        max: { x: c.x + u.x / 2, y: c.y + u.y / 2, z: c.z + u.z / 2 } };
    }
    if (typeof p.x === 'number' && typeof p.z === 'number') {
      const lebar = angka(p.lebar, angka(p.w, 1)), dalam = angka(p.kedalaman, angka(p.d, 1));
      const tinggi = angka(p.tinggi, angka(p.h, 3)), y = angka(p.y, 0);
      return { min: { x: p.x - lebar / 2, y, z: p.z - dalam / 2 },
        max: { x: p.x + lebar / 2, y: y + tinggi, z: p.z + dalam / 2 } };
    }
    return null;
  }
  const tumpangTindih = (a, b) =>
    a.min.x < b.max.x && a.max.x > b.min.x &&
    a.min.y < b.max.y && a.max.y > b.min.y &&
    a.min.z < b.max.z && a.max.z > b.min.z;
  // Segmen XZ memotong AABB (diperluas radius)? Metode slab.
  function segmenKenaAABBXZ(dari, ke, bb, radius) {
    const r = radius || 0;
    const minX = bb.min.x - r, maxX = bb.max.x + r;
    const minZ = bb.min.z - r, maxZ = bb.max.z + r;
    let t0 = 0, t1 = 1;
    const dx = ke.x - dari.x, dz = ke.z - dari.z;
    if (Math.abs(dx) < 1e-12) { if (dari.x < minX || dari.x > maxX) return false; }
    else {
      let ta = (minX - dari.x) / dx, tb = (maxX - dari.x) / dx;
      if (ta > tb) { const s = ta; ta = tb; tb = s; }
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      if (t0 > t1) return false;
    }
    if (Math.abs(dz) < 1e-12) { if (dari.z < minZ || dari.z > maxZ) return false; }
    else {
      let ta = (minZ - dari.z) / dz, tb = (maxZ - dari.z) / dz;
      if (ta > tb) { const s = ta; ta = tb; tb = s; }
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      if (t0 > t1) return false;
    }
    return true;
  }
  const titikDalamAABBXZ = (p, bb, r) =>
    p.x > bb.min.x - (r || 0) && p.x < bb.max.x + (r || 0) &&
    p.z > bb.min.z - (r || 0) && p.z < bb.max.z + (r || 0);

  // ---------- registri ----------
  function buatRegistri() {
    const objekMap = new Map();       // id -> record (urutan daftar = deterministik)
    const pemeranMap = new Map();     // id -> {id,pos,hadap,tangan:{kiri,kanan}}
    let lingkungan = { waktu: 0, cuaca: 'cerah', waktuHari: 'siang' };
    let terakhirDipegang = null;      // untuk letakkan(pos)/serahkan(ke) singkat

    const gagal = alasan => ({ ok: false, alasan });

    function daftarObjek(def) {
      const o = normalisasiObjek(def);
      objekMap.set(o.id, o);
      return o;
    }
    function objek(id) { return objekMap.get(String(id)) || null; }
    function daftarSemua() { return Array.from(objekMap.values()); }
    function hapusObjek(id) { return objekMap.delete(String(id)); }
    function kosongkan() { objekMap.clear(); pemeranMap.clear(); terakhirDipegang = null; }

    function daftarPemeran(def) {
      if (!def || !def.id) throw new Error('daftarPemeran: id wajib');
      const p = {
        id: String(def.id),
        pos: vec(def.pos || def.posisi, { x: 0, y: 0, z: 0 }, Array.isArray(def.posisi)),
        hadap: angka(def.hadap, 0),
        tangan: {
          kiri: def.tangan && def.tangan.kiri ? vec(def.tangan.kiri) : null,
          kanan: def.tangan && def.tangan.kanan ? vec(def.tangan.kanan) : null,
        },
      };
      pemeranMap.set(p.id, p);
      return p;
    }
    function pemeran(id) { return pemeranMap.get(String(id)) || null; }
    // Perbarui posisi tangan pemeran (dari pose/rig) — pegangan mengikutinya.
    function aturTangan(pemeranId, tangan) {
      let p = pemeran(pemeranId);
      if (!p) p = daftarPemeran({ id: pemeranId });
      if (tangan) {
        if (tangan.kiri) p.tangan.kiri = vec(tangan.kiri);
        if (tangan.kanan) p.tangan.kanan = vec(tangan.kanan);
        if (tangan.pos) p.pos = vec(tangan.pos);
        if (typeof tangan.hadap === 'number') p.hadap = tangan.hadap;
      }
      ikutiAnchor();
      return p;
    }
    // Posisi objek dipegang = tangan + offset anchor terputar rotasi anchor.
    function posisiAnchor(o) {
      const a = o.anchor && typeof o.anchor === 'object' ? o.anchor : {};
      const pemilik = pemeran(o.dipegangOleh || a.pemeran);
      const tanganNama = o.tangan || a.tangan || 'kanan';
      const tanganPos = pemilik && pemilik.tangan[tanganNama];
      if (!tanganPos) return null;
      const offset = a.offset ? vec(a.offset) : { x: 0, y: 0, z: 0 };
      const rot = a.rotasi ? rotasiDari(a.rotasi) : { x: 0, y: 0, z: 0 };
      return tambah(tanganPos, putarEuler(offset, rot));
    }
    function ikutiAnchor() {
      for (const o of objekMap.values()) {
        if (!o.dipegangOleh) continue;
        const p = posisiAnchor(o);
        if (p) o.pos = p;
      }
    }

    /*
     * ambil(objekId, pemeranId, opsi?) — pemeran mengambil objek.
     * opsi: tangan 'kiri'|'kanan', anchor {offset,rotasi}, cekJangkauan
     * (bool; butuh pemeran terdaftar), waktu.
     */
    function ambil(objekId, pemeranId, opsi) {
      const o = objek(objekId);
      if (!o) return gagal('objek tidak ditemukan: ' + objekId);
      if (o.dipegangOleh && o.dipegangOleh !== String(pemeranId))
        return gagal('objek sedang dipegang ' + o.dipegangOleh);
      if (o.fisika.jenis === 'statis') return gagal('objek statis tidak bisa diambil');
      const opt = opsi || {};
      if (opt.cekJangkauan) {
        const p = pemeran(pemeranId);
        if (p) {
          const bahu = posisiBahu(p, opt.tangan === 'kiri' ? -1 : 1);
          const cek = cekJangkauan(bahu, titikInteraksiDunia(o),
            DIM.lenganAtas, DIM.lenganBawah);
          if (!cek.tercapai)
            return { ok: false, alasan: 'tangan tidak mencapai objek', cek };
        }
      }
      o.dipegangOleh = String(pemeranId);
      o.tangan = opt.tangan === 'kiri' ? 'kiri' : 'kanan';
      o.anchor = {
        pemeran: String(pemeranId), tangan: o.tangan,
        offset: opt.anchor && opt.anchor.offset ? vec(opt.anchor.offset) : { x: 0, y: 0, z: 0 },
        rotasi: opt.anchor && opt.anchor.rotasi ? rotasiDari(opt.anchor.rotasi)
          : { x: 0, y: 0, z: 0 },
      };
      o.status = 'dipegang';
      o.fisika.kecepatan = { x: 0, y: 0, z: 0 };
      o.fisika.kecepatanSudut = { x: 0, y: 0, z: 0 };
      o.fisika.tidur = false;
      terakhirDipegang = o.id;
      ikutiAnchor();
      return { ok: true, objek: o };
    }
    /*
     * letakkan(objekId, pos, opsi?) atau bentuk singkat letakkan(pos)
     * untuk objek terakhir dipegang. opsi: rotasi, kecepatanAwal
     * (melempar pelan), permukaanY (lantai; pos.y dijepit tidak menembus).
     */
    function letakkan(a, b, opsi) {
      let id, pos, opt = opsi || {};
      if (b == null || (typeof b === 'object' && !Array.isArray(b) &&
          b.x === undefined && b.z === undefined)) {
        id = terakhirDipegang; pos = a; if (b) opt = b;
      } else { id = a; pos = b; }
      const o = id ? objek(id) : null;
      if (!o) return gagal('letakkan: objek tidak ditemukan: ' + id);
      o.pos = vec(pos, o.pos, Array.isArray(pos) && pos.length === 2);
      if (opt.rotasi != null) o.rotasi = rotasiDari(opt.rotasi);
      const lantai = typeof opt.permukaanY === 'function'
        ? opt.permukaanY(o.pos.x, o.pos.z) : angka(opt.permukaanY, null);
      if (lantai != null)
        o.pos.y = Math.max(o.pos.y, lantai + o.collider.setengah.y);
      o.dipegangOleh = null; o.tangan = null; o.anchor = null;
      o.status = 'bebas';
      o.fisika.kecepatan = opt.kecepatanAwal ? vec(opt.kecepatanAwal) : { x: 0, y: 0, z: 0 };
      o.fisika.tidur = false;
      if (terakhirDipegang === o.id) terakhirDipegang = null;
      return { ok: true, objek: o };
    }
    /*
     * serahkan(objekId, kePemeranId, opsi?) atau serahkan(kePemeranId)
     * untuk objek terakhir dipegang. Pegangan berpindah tangan pemilik baru.
     */
    function serahkan(a, b, opsi) {
      let id, ke, opt = opsi || {};
      if (b == null) { id = terakhirDipegang; ke = a; }
      else { id = a; ke = b; }
      const o = id ? objek(id) : null;
      if (!o) return gagal('serahkan: objek tidak ditemukan: ' + id);
      if (!o.dipegangOleh) return gagal('objek tidak sedang dipegang siapa pun');
      const dari = o.dipegangOleh;
      o.dipegangOleh = null; // lepas sesaat agar ambil() tidak menolak
      const hasil = ambil(o.id, ke, opt);
      if (!hasil.ok) { o.dipegangOleh = dari; return hasil; }
      return { ok: true, objek: o, dari, ke: String(ke) };
    }

    // Animasi bukaan deterministik: sudut = fungsi(waktu), bukan akumulasi.
    function animasikanBukaan(o, ke, waktu, durasi) {
      const mulai = angka(waktu, lingkungan.waktu);
      o.animasi = { dari: bukaanPada(o, mulai), ke: jepit(ke, 0, 1),
        mulai, durasi: Math.max(0.01, angka(durasi, 0.9)) };
      o.status = ke > 0.5 ? 'terbuka' : 'tertutup';
      o.bukaan = bukaanPada(o, mulai);
      return { ok: true, objek: o, bukaan: o.bukaan, sudut: sudutPintu(o) };
    }
    function bukaPintu(id, waktu, durasi) {
      const o = objek(id);
      if (!o) return gagal('pintu tidak ditemukan: ' + id);
      return animasikanBukaan(o, 1, waktu, durasi);
    }
    function tutupPintu(id, waktu, durasi) {
      const o = objek(id);
      if (!o) return gagal('pintu tidak ditemukan: ' + id);
      return animasikanBukaan(o, 0, waktu, durasi);
    }
    function bukaPayung(id, waktu, durasi) {
      const o = objek(id);
      if (!o) return gagal('payung tidak ditemukan: ' + id);
      return animasikanBukaan(o, 1, waktu, durasi == null ? 0.6 : durasi);
    }
    function tutupPayung(id, waktu, durasi) {
      const o = objek(id);
      if (!o) return gagal('payung tidak ditemukan: ' + id);
      return animasikanBukaan(o, 0, waktu, durasi == null ? 0.6 : durasi);
    }
    function bukaLaci(id, waktu, durasi) {
      const o = objek(id);
      if (!o) return gagal('laci tidak ditemukan: ' + id);
      return animasikanBukaan(o, 1, waktu, durasi == null ? 0.7 : durasi);
    }
    function tutupLaci(id, waktu, durasi) {
      const o = objek(id);
      if (!o) return gagal('laci tidak ditemukan: ' + id);
      return animasikanBukaan(o, 0, waktu, durasi == null ? 0.7 : durasi);
    }
    // Generik: buka/tutup menurut jenis objek.
    function buka(id, waktu, durasi) {
      const o = objek(id);
      if (!o) return gagal('objek tidak ditemukan: ' + id);
      if (o.jenis === 'payung') return bukaPayung(id, waktu, durasi);
      if (o.jenis === 'laci') return bukaLaci(id, waktu, durasi);
      return bukaPintu(id, waktu, durasi);
    }
    function tutup(id, waktu, durasi) {
      const o = objek(id);
      if (!o) return gagal('objek tidak ditemukan: ' + id);
      if (o.jenis === 'payung') return tutupPayung(id, waktu, durasi);
      if (o.jenis === 'laci') return tutupLaci(id, waktu, durasi);
      return tutupPintu(id, waktu, durasi);
    }
    // Radius efektif payung pada bukaan saat ini (untuk teduhan/collider).
    function radiusPayung(o, waktu) {
      const b = bukaanPada(o, waktu);
      return lerp(0.09, Math.max(o.ukuran.x, o.ukuran.z) / 2, halus(b));
    }

    /*
     * tarikKursi(id, arahAtauJarak, opsi?) — geser kursi keluar dari meja.
     * arahAtauJarak: angka (jarak ke arah belakang kursi, -Z lokal) atau
     * vektor arah {x,z}. Kursi yang diduduki tidak bisa ditarik.
     */
    function tarikKursi(id, arahAtauJarak, opsi) {
      const o = objek(id);
      if (!o) return gagal('kursi tidak ditemukan: ' + id);
      if (o.didudukiOleh) return gagal('kursi sedang diduduki ' + o.didudukiOleh);
      let geser;
      if (typeof arahAtauJarak === 'number' || arahAtauJarak == null) {
        const jarakTarik = angka(arahAtauJarak, 0.45);
        geser = putarY({ x: 0, y: 0, z: -jarakTarik }, o.rotasi.y);
      } else {
        const arah = normal({ x: angka(arahAtauJarak.x, 0), y: 0, z: angka(arahAtauJarak.z, 0) });
        geser = kali(arah, angka(opsi && opsi.jarak, 0.45));
      }
      o.pos = tambah(o.pos, geser);
      o.status = 'ditarik';
      return { ok: true, objek: o, pos: { x: o.pos.x, y: o.pos.y, z: o.pos.z } };
    }
    /*
     * dudukKursi(id, pemeranId) — tandai kursi diduduki; balikan titik
     * duduk + hadap yang harus dipakai pemeran (menghadap +Z lokal kursi).
     * berdiriKursi(id) melepasnya.
     */
    function dudukKursi(id, pemeranId) {
      const o = objek(id);
      if (!o) return gagal('kursi tidak ditemukan: ' + id);
      if (o.didudukiOleh && o.didudukiOleh !== String(pemeranId))
        return gagal('kursi sudah diduduki ' + o.didudukiOleh);
      o.didudukiOleh = String(pemeranId);
      o.status = 'diduduki';
      const titik = titikInteraksiDunia(o);
      return { ok: true, objek: o, pos: { x: titik.x, y: o.pos.y, z: titik.z },
        tinggiDuduk: titik.y, hadap: o.rotasi.y };
    }
    function berdiriKursi(id) {
      const o = objek(id);
      if (!o) return gagal('kursi tidak ditemukan: ' + id);
      o.didudukiOleh = null;
      o.status = 'bebas';
      return { ok: true, objek: o };
    }
    /*
     * sapu(objekId, pemeranId, waktu) — pose menyapu deterministik:
     * target dua tangan pada gagang yang berayun sinus terhadap waktu,
     * plus sudut sapu. Pemanggil memberi target ini ke IK/gesture.
     */
    function sapu(objekId, pemeranId, waktu) {
      const o = objek(objekId);
      if (!o) return gagal('sapu tidak ditemukan: ' + objekId);
      const p = pemeran(pemeranId) || { pos: { x: o.pos.x, y: 0, z: o.pos.z - 0.6 }, hadap: 0 };
      const t = angka(waktu, lingkungan.waktu);
      const ayun = Math.sin(t * 2.4) * 0.42;              // rad, periode ~2.6 dtk
      const hadap = angka(p.hadap, 0);
      const depan = { x: Math.sin(hadap), y: 0, z: Math.cos(hadap) };
      const samping = { x: Math.cos(hadap), y: 0, z: -Math.sin(hadap) };
      const pangkal = tambah(p.pos, tambah(kali(depan, 0.85), kali(samping, Math.sin(ayun) * 0.55)));
      const gagangAtas = { x: pangkal.x - depan.x * 0.35, y: p.pos.y + 1.55,
        z: pangkal.z - depan.z * 0.35 };
      const gagangBawah = { x: lerp(gagangAtas.x, pangkal.x, 0.55),
        y: p.pos.y + 0.95, z: lerp(gagangAtas.z, pangkal.z, 0.55) };
      o.pos = { x: pangkal.x, y: p.pos.y + o.ukuran.y / 2, z: pangkal.z };
      o.rotasi = { x: 0.5, y: hadap + ayun, z: ayun * 0.6 };
      o.status = 'menyapu';
      return { ok: true, objek: o, sudut: ayun,
        targetTanganKanan: gagangAtas, targetTanganKiri: gagangBawah,
        ujungSapu: { x: pangkal.x, y: p.pos.y, z: pangkal.z } };
    }

    // dorong(objekId, impuls) — impuls {x,y,z} (kg·m/dtk); dv = impuls/massa.
    function dorong(objekId, impuls) {
      const o = objek(objekId);
      if (!o) return gagal('objek tidak ditemukan: ' + objekId);
      if (o.fisika.jenis !== 'dinamis')
        return gagal('hanya objek dinamis yang bisa didorong (jenis: ' + o.fisika.jenis + ')');
      if (o.dipegangOleh) return gagal('objek sedang dipegang ' + o.dipegangOleh);
      const j = vec(impuls);
      o.fisika.kecepatan = tambah(o.fisika.kecepatan, kali(j, 1 / o.fisika.massa));
      o.fisika.tidur = false;
      o.status = 'bergerak';
      return { ok: true, objek: o, kecepatan: salin(o.fisika.kecepatan),
        momentum: momentum(o) };
    }
    function momentum(o) {
      const rec = typeof o === 'string' ? objek(o) : o;
      if (!rec) return null;
      return kali(rec.fisika.kecepatan, rec.fisika.massa);
    }

    /*
     * langkah(dt, penghalang, permukaanY) — satu langkah fisika semua
     * objek dinamis yang tidak dipegang. Deterministik: substep tetap
     * <= 1/120 dtk, urutan objek = urutan daftar.
     *   penghalang : array AABB (bentuk lihat aabbPenghalang) — boleh kosong
     *   permukaanY : angka | fungsi(x,z)->y lantai (bawaan 0)
     * Gravitasi, hambatan udara, gesekan lantai, pantulan, tabrakan AABB
     * lantai+penghalang (resolusi sumbu penetrasi terkecil), menggelinding
     * sederhana untuk bola/kaleng, dan tumbukan antarobjek dinamis dengan
     * kekekalan momentum. Objek TIDAK pernah menembus lantai.
     * Balikan: daftar peristiwa [{jenis:'mendarat'|'tabrakan'|'tumbukan',
     * objekId, dengan?, kecepatanTabrak}].
     */
    function langkah(dt, penghalang, permukaanY) {
      const peristiwa = [];
      const total = jepit(angka(dt, 0), 0, 0.25);
      if (total <= 0) return peristiwa;
      const lantaiDi = typeof permukaanY === 'function' ? permukaanY
        : () => angka(permukaanY, 0);
      const kotak = (penghalang || []).map(aabbPenghalang).filter(Boolean);
      const dinamis = daftarSemua().filter(o =>
        o.fisika.jenis === 'dinamis' && !o.dipegangOleh);
      const sub = Math.max(1, Math.ceil(total / (1 / 120)));
      const h = total / sub;
      for (let s = 0; s < sub; s++) {
        for (const o of dinamis) langkahSatu(o, h, kotak, lantaiDi, peristiwa);
        tumbukanAntarObjek(dinamis, peristiwa);
      }
      return peristiwa;
    }
    function langkahSatu(o, h, kotak, lantaiDi, peristiwa) {
      const f = o.fisika;
      if (f.tidur) return;
      f.kecepatan.y -= GRAVITASI * h;
      const redam = Math.max(0, 1 - f.hambatanUdara * h);
      f.kecepatan.x *= redam; f.kecepatan.z *= redam;
      o.pos = tambah(o.pos, kali(f.kecepatan, h));
      const setengah = o.collider.setengah;
      let diLantai = false;
      // lantai: jepit keras, tidak menembus
      const lantaiY = lantaiDi(o.pos.x, o.pos.z);
      if (o.pos.y - setengah.y < lantaiY) {
        o.pos.y = lantaiY + setengah.y;
        diLantai = true;
        if (f.kecepatan.y < 0) {
          const vTabrak = -f.kecepatan.y;
          f.kecepatan.y = vTabrak > 0.9 ? vTabrak * f.pantulan : 0;
          if (vTabrak > 0.9 && peristiwa.length < 64)
            peristiwa.push({ jenis: 'mendarat', objekId: o.id, kecepatanTabrak: vTabrak });
        }
      }
      // penghalang AABB: dorong keluar sepanjang sumbu penetrasi terkecil
      for (const bb of kotak) {
        const saya = aabbObjek(o);
        if (!tumpangTindih(saya, bb)) continue;
        const pen = [
          { sumbu: 'x', nilai: Math.min(saya.max.x - bb.min.x, bb.max.x - saya.min.x),
            arah: o.pos.x < (bb.min.x + bb.max.x) / 2 ? -1 : 1 },
          { sumbu: 'y', nilai: Math.min(saya.max.y - bb.min.y, bb.max.y - saya.min.y),
            arah: o.pos.y < (bb.min.y + bb.max.y) / 2 ? -1 : 1 },
          { sumbu: 'z', nilai: Math.min(saya.max.z - bb.min.z, bb.max.z - saya.min.z),
            arah: o.pos.z < (bb.min.z + bb.max.z) / 2 ? -1 : 1 },
        ].sort((p, q) => p.nilai - q.nilai)[0];
        o.pos[pen.sumbu] += pen.arah * pen.nilai;
        const v = f.kecepatan[pen.sumbu];
        if (v * pen.arah < 0) {
          f.kecepatan[pen.sumbu] = Math.abs(v) > 0.9 ? -v * f.pantulan : 0;
          if (Math.abs(v) > 0.9 && peristiwa.length < 64)
            peristiwa.push({ jenis: 'tabrakan', objekId: o.id,
              sumbu: pen.sumbu, kecepatanTabrak: Math.abs(v) });
        }
        if (pen.sumbu === 'y' && pen.arah > 0) diLantai = true;
      }
      // jepit lantai sekali lagi setelah resolusi penghalang
      const lantaiY2 = lantaiDi(o.pos.x, o.pos.z);
      if (o.pos.y - setengah.y < lantaiY2) {
        o.pos.y = lantaiY2 + setengah.y;
        if (f.kecepatan.y < 0) f.kecepatan.y = 0;
        diLantai = true;
      }
      if (diLantai && f.kecepatan.y === 0) {
        // gesekan lantai: perlambatan mu*g melawan arah gerak horizontal
        const vH = Math.sqrt(f.kecepatan.x ** 2 + f.kecepatan.z ** 2);
        if (vH > 0) {
          const kurangi = Math.min(vH, f.gesekan * GRAVITASI * h);
          const skala = (vH - kurangi) / vH;
          f.kecepatan.x *= skala; f.kecepatan.z *= skala;
        }
        if (MENGELINDING.includes(o.jenis)) {
          // menggelinding tanpa slip: omega = (atas x v) / r
          const r = Math.max(0.02, setengah.y);
          f.kecepatanSudut = {
            x: f.kecepatan.z / r, y: 0, z: -f.kecepatan.x / r,
          };
          o.rotasi.x += f.kecepatanSudut.x * h;
          o.rotasi.z += f.kecepatanSudut.z * h;
        }
        if (vH < 0.02) {
          f.kecepatan.x = 0; f.kecepatan.z = 0;
          f.kecepatanSudut = { x: 0, y: 0, z: 0 };
          f.tidur = true;
          if (o.status === 'bergerak') o.status = 'bebas';
        }
      } else if (MENGELINDING.includes(o.jenis)) {
        o.rotasi.x += f.kecepatanSudut.x * h;
        o.rotasi.z += f.kecepatanSudut.z * h;
      }
    }
    // Tumbukan AABB antarobjek dinamis: impuls elastis sebagian,
    // momentum total kekal (restitusi = min kedua objek).
    function tumbukanAntarObjek(dinamis, peristiwa) {
      for (let i = 0; i < dinamis.length; i++) {
        for (let j = i + 1; j < dinamis.length; j++) {
          const a = dinamis[i], b = dinamis[j];
          const ba = aabbObjek(a), bb = aabbObjek(b);
          if (!tumpangTindih(ba, bb)) continue;
          const penX = Math.min(ba.max.x - bb.min.x, bb.max.x - ba.min.x);
          const penY = Math.min(ba.max.y - bb.min.y, bb.max.y - ba.min.y);
          const penZ = Math.min(ba.max.z - bb.min.z, bb.max.z - ba.min.z);
          const sumbu = penX <= penY && penX <= penZ ? 'x'
            : penY <= penZ ? 'y' : 'z';
          const pen = sumbu === 'x' ? penX : sumbu === 'y' ? penY : penZ;
          const arah = a.pos[sumbu] < b.pos[sumbu] ? -1 : 1;
          const ma = a.fisika.massa, mb = b.fisika.massa;
          const totalM = ma + mb;
          a.pos[sumbu] += arah * pen * (mb / totalM);
          b.pos[sumbu] -= arah * pen * (ma / totalM);
          const va = a.fisika.kecepatan[sumbu], vb = b.fisika.kecepatan[sumbu];
          const rel = (va - vb) * arah; // >0 berarti menjauh setelah pisah
          if (rel < 0) {
            const e = Math.min(a.fisika.pantulan, b.fisika.pantulan);
            const impuls = -(1 + e) * (va - vb) / (1 / ma + 1 / mb);
            a.fisika.kecepatan[sumbu] = va + impuls / ma;
            b.fisika.kecepatan[sumbu] = vb - impuls / mb;
            a.fisika.tidur = false; b.fisika.tidur = false;
            if (Math.abs(va - vb) > 0.9 && peristiwa.length < 64)
              peristiwa.push({ jenis: 'tumbukan', objekId: a.id, dengan: b.id,
                kecepatanTabrak: Math.abs(va - vb) });
          }
        }
      }
    }

    // perbarui(waktu, tanganPemeran?) — majukan animasi bukaan ke waktu
    // itu + objek dipegang mengikuti anchor tangan.
    // tanganPemeran: {pemeranId: {kiri, kanan, pos, hadap}} (opsional).
    function perbarui(waktu, tanganPemeran) {
      lingkungan.waktu = angka(waktu, lingkungan.waktu);
      if (tanganPemeran) {
        for (const id of Object.keys(tanganPemeran)) {
          let p = pemeran(id);
          if (!p) p = daftarPemeran({ id });
          const t = tanganPemeran[id] || {};
          if (t.kiri) p.tangan.kiri = vec(t.kiri);
          if (t.kanan) p.tangan.kanan = vec(t.kanan);
          if (t.pos) p.pos = vec(t.pos);
          if (typeof t.hadap === 'number') p.hadap = t.hadap;
        }
      }
      for (const o of objekMap.values()) {
        if (o.animasi) {
          o.bukaan = bukaanPada(o, lingkungan.waktu);
          if (lingkungan.waktu >= o.animasi.mulai + o.animasi.durasi) {
            o.bukaan = o.animasi.ke;
            o.animasi = null;
          }
        }
      }
      ikutiAnchor();
      return lingkungan.waktu;
    }
    function aturLingkungan(baru) {
      lingkungan = Object.assign({}, lingkungan, salin(baru || {}));
      return salin(lingkungan);
    }

    // ---------- persistent scene state ----------
    function snapshot() {
      return {
        versi: VERSI,
        lingkungan: salin(lingkungan),
        terakhirDipegang,
        pemeran: Array.from(pemeranMap.values()).map(p => salin(p)),
        objek: daftarSemua().map(o => salin(o)),
      };
    }
    function pulihkan(snap) {
      if (!snap || typeof snap !== 'object' || !Array.isArray(snap.objek))
        return gagal('snapshot tidak sah');
      objekMap.clear(); pemeranMap.clear();
      lingkungan = Object.assign({ waktu: 0, cuaca: 'cerah', waktuHari: 'siang' },
        salin(snap.lingkungan || {}));
      for (const p of snap.pemeran || []) {
        const rec = daftarPemeran(p);
        if (p.tangan) {
          rec.tangan.kiri = p.tangan.kiri ? vec(p.tangan.kiri) : null;
          rec.tangan.kanan = p.tangan.kanan ? vec(p.tangan.kanan) : null;
        }
      }
      for (const def of snap.objek) {
        const o = normalisasiObjek(def);
        // pulihkan state dinamis persis (normalisasi hanya mengisi bawaan)
        o.bukaan = jepit(angka(def.bukaan, 0), 0, 1);
        o.animasi = def.animasi ? salin(def.animasi) : null;
        o.status = def.status || o.status;
        o.dipegangOleh = def.dipegangOleh || null;
        o.tangan = def.tangan || null;
        o.anchor = def.anchor ? salin(def.anchor) : null;
        o.didudukiOleh = def.didudukiOleh || null;
        if (def.fisika) {
          o.fisika.kecepatan = vec(def.fisika.kecepatan);
          o.fisika.kecepatanSudut = vec(def.fisika.kecepatanSudut);
          o.fisika.tidur = !!def.fisika.tidur;
        }
        objekMap.set(o.id, o);
      }
      terakhirDipegang = snap.terakhirDipegang || null;
      ikutiAnchor();
      return { ok: true, jumlahObjek: objekMap.size };
    }

    const api = {
      daftarObjek, objek, daftarSemua, hapusObjek, kosongkan,
      daftarPemeran, pemeran, aturTangan,
      ambil, letakkan, serahkan,
      bukaPintu, tutupPintu, bukaPayung, tutupPayung, bukaLaci, tutupLaci,
      buka, tutup, radiusPayung,
      tarikKursi, dudukKursi, berdiriKursi, sapu,
      dorong, momentum, langkah, perbarui, aturLingkungan,
      snapshot, pulihkan,
      targetTangan: (aksi, konteks) => targetTangan(aksi,
        Object.assign({ registri: api }, konteks || {})),
      periksa: (naskah, konteks) => periksa(naskah,
        Object.assign({ objek: daftarSemua() }, konteks || {})),
    };
    return api;
  }

  // ---------- scene inspector ----------
  const FIELD_NASKAH = ['judul', 'rasio', 'resolusi', 'fps', 'panggung',
    'waktu', 'cuaca', 'gayaKarakter', 'musik', 'figuran', 'pemeran',
    'adegan', 'mood', 'versiApi', 'fisik', 'objek', 'audio', 'suara'];
  const FIELD_ADEGAN = ['durasi', 'kamera', 'aksi', 'dialog', 'narasi',
    'subtitle', 'tampil', 'panggung', 'waktu', 'cuaca', 'musik', 'mood',
    'audio', 'suara', 'transisi', 'objek'];
  const FIELD_AKSI = ['pemeran', 'animasi', 'postur', 'gesture', 'gestureT',
    'gestureDurasi', 'ekspresi', 'aksen', 'posisi', 'ke', 'hadap', 'y',
    'mulai', 'durasi', 'properti', 'interaksi', 'lihat', 'lirikan',
    'ekspresiIntensitas', 'transisi', 'objek', 'ambil', 'pegang'];
  const FIELD_DIALOG = ['pemeran', 'teks', 'mulai', 'durasi', 'emosi'];
  const FIELD_KAMERA = ['preset', 'gerakan', 'pos', 'target', 'fov', 'rasio'];

  /*
   * periksa(naskah, konteks?) -> [{tingkat:'Error'|'Warning'|'Suggestion',
   *   kode, pesan, adegan?, pemeran?, objek?}] terurut Error>Warning>Suggestion.
   * konteks (semua opsional):
   *   objek: [definisi/record objek berkoordinat] (bawaan: registri bawaan)
   *   penghalang: [AABB]            kamera: {pos,target,fov}
   *   batasPanggung: {minX,maxX,minZ,maxZ}
   *   jalurBebas(dari,ke,pemeranId)->bool   cariJalur(dari,ke)->{ok}|null
   *   tujuanTercapai(ke,pemeranId)->bool
   *   audioTersedia: [nama] | audioAda(nama)->bool
   *   propertiDikenal: [nama]       kecepatanBicara: karakter/detik (14)
   *   panjangLengan, tinggiBahu, radiusBadan: override proporsi
   * Audio tidak ditemukan SELALU Warning, tidak pernah Error.
   */
  function periksa(naskah, konteks) {
    const k = konteks || {};
    const temuan = [];
    const tambahTemuan = (tingkat, kode, pesan, ekstra) =>
      temuan.push(Object.assign({ tingkat, kode, pesan }, ekstra || {}));
    if (!naskah || typeof naskah !== 'object') {
      tambahTemuan('Error', 'naskah-tidak-sah', 'naskah bukan objek JSON');
      return temuan;
    }
    for (const f of Object.keys(naskah))
      if (!FIELD_NASKAH.includes(f))
        tambahTemuan('Suggestion', 'properti-tak-dikenal',
          'field naskah tidak dikenal: "' + f + '"');

    const objekDaftar = (k.objek || []).map(o => (o && o.collider ? o : normalisasiObjek(o)));
    const objekById = new Map(objekDaftar.map(o => [o.id, o]));
    const penghalang = (k.penghalang || []).map(aabbPenghalang).filter(Boolean);
    const propertiDikenal = new Set(k.propertiDikenal || PROPERTI_DIKENAL);
    const radiusBadan = angka(k.radiusBadan, DIM.radiusBadan);
    const jangkauan = angka(k.panjangLengan, DIM.jangkauan);
    const tinggiBahu = angka(k.tinggiBahu, DIM.bahuY);
    const kecepatanBicara = Math.max(1, angka(k.kecepatanBicara, 14));

    // objek saling tumpang tindih (tembus)
    for (let i = 0; i < objekDaftar.length; i++) {
      for (let j = i + 1; j < objekDaftar.length; j++) {
        const a = objekDaftar[i], b = objekDaftar[j];
        if (a.dipegangOleh || b.dipegangOleh) continue;
        if (!tumpangTindih(aabbObjek(a), aabbObjek(b))) continue;
        const dinamisTerlibat = a.fisika.jenis === 'dinamis' || b.fisika.jenis === 'dinamis';
        tambahTemuan(dinamisTerlibat ? 'Error' : 'Warning', 'objek-tembus',
          'objek "' + a.id + '" dan "' + b.id + '" saling menembus (AABB tumpang tindih)',
          { objek: a.id });
      }
    }

    const posPemeran = new Map();   // id -> {x,y,z} posisi terakhir diketahui
    for (const p of naskah.pemeran || []) {
      if (p && p.id && p.posisi)
        posPemeran.set(String(p.id),
          vec(p.posisi, { x: 0, y: 0, z: 0 }, p.posisi.length === 2));
    }
    const audioGlobal = [].concat(naskah.audio || [], naskah.suara || []);

    (naskah.adegan || []).forEach((adegan, ai) => {
      const no = ai + 1;
      const durasiAdegan = angka(adegan.durasi, 0);
      for (const f of Object.keys(adegan))
        if (!FIELD_ADEGAN.includes(f))
          tambahTemuan('Suggestion', 'properti-tak-dikenal',
            'adegan ' + no + ': field tidak dikenal: "' + f + '"', { adegan: no });
      if (adegan.kamera)
        for (const f of Object.keys(adegan.kamera))
          if (!FIELD_KAMERA.includes(f))
            tambahTemuan('Suggestion', 'properti-tak-dikenal',
              'adegan ' + no + ': field kamera tidak dikenal: "' + f + '"', { adegan: no });

      // kamera terhalang: segmen kamera->target menembus penghalang/objek tinggi
      const kam = (adegan.kamera && adegan.kamera.pos) ? adegan.kamera : k.kamera;
      if (kam && kam.pos && kam.target) {
        const dari = vec(kam.pos), ke = vec(kam.target);
        const penghalangKamera = penghalang.concat(
          objekDaftar.filter(o => o.ukuran.y > 1.2).map(aabbObjek));
        for (const bb of penghalangKamera) {
          if (bb.max.y < Math.min(dari.y, ke.y)) continue;
          if (segmenKenaAABBXZ(dari, ke, bb, 0) &&
              !titikDalamAABBXZ(ke, bb, 0)) {
            tambahTemuan('Warning', 'kamera-terhalang',
              'adegan ' + no + ': pandangan kamera terhalang objek/penghalang di jalur ke target',
              { adegan: no });
            break;
          }
        }
      }

      const periksaKeluarFrame = (id, pos) => {
        if (k.batasPanggung) {
          const b = k.batasPanggung;
          if (pos.x < angka(b.minX, -Infinity) || pos.x > angka(b.maxX, Infinity) ||
              pos.z < angka(b.minZ, -Infinity) || pos.z > angka(b.maxZ, Infinity))
            tambahTemuan('Warning', 'keluar-frame',
              'adegan ' + no + ': pemeran "' + id + '" di luar batas panggung (' +
              pos.x.toFixed(1) + ', ' + pos.z.toFixed(1) + ')',
              { adegan: no, pemeran: id });
        }
        if (kam && kam.pos && kam.target) {
          const dari = vec(kam.pos), arahLihat = normal(kurang(vec(kam.target), dari));
          const kePemeran = kurang({ x: pos.x, y: tinggiBahu, z: pos.z }, dari);
          const d = panjang(kePemeran);
          if (d > 0.01) {
            const cosSudut = dot(arahLihat, kali(kePemeran, 1 / d));
            const setengahFov = (angka(kam.fov, 50) / 2 + 8) * Math.PI / 180;
            if (cosSudut < Math.cos(setengahFov))
              tambahTemuan('Warning', 'keluar-frame',
                'adegan ' + no + ': pemeran "' + id + '" kemungkinan di luar frame kamera',
                { adegan: no, pemeran: id });
          }
        }
      };
      const periksaTembus = (id, pos) => {
        for (const o of objekDaftar) {
          if (o.dipegangOleh === id || o.didudukiOleh === id) continue;
          if (o.jenis === 'kursi' || o.jenis === 'meja') continue; // boleh rapat
          const bb = aabbObjek(o);
          if (bb.max.y < 0.3) continue;
          if (titikDalamAABBXZ(pos, bb, radiusBadan * 0.6))
            tambahTemuan('Error', 'pemeran-tembus-objek',
              'adegan ' + no + ': pemeran "' + id + '" menembus objek "' + o.id + '"',
              { adegan: no, pemeran: id, objek: o.id });
        }
        for (const bb of penghalang)
          if (titikDalamAABBXZ(pos, bb, radiusBadan * 0.6))
            tambahTemuan('Error', 'pemeran-tembus-objek',
              'adegan ' + no + ': pemeran "' + id + '" berada di dalam penghalang',
              { adegan: no, pemeran: id });
      };

      for (const aksi of adegan.aksi || []) {
        for (const f of Object.keys(aksi))
          if (!FIELD_AKSI.includes(f))
            tambahTemuan('Suggestion', 'properti-tak-dikenal',
              'adegan ' + no + ': field aksi tidak dikenal: "' + f + '"',
              { adegan: no, pemeran: aksi.pemeran });
        const id = aksi.pemeran != null ? String(aksi.pemeran) : null;
        const sebelum = id ? posPemeran.get(id) : null;
        let sesudah = sebelum;

        if (aksi.posisi && id) {
          sesudah = vec(aksi.posisi, { x: 0, y: angka(aksi.y, 0), z: 0 },
            aksi.posisi.length === 2);
          const lompat = sebelum ? jarak(
            { x: sebelum.x, y: 0, z: sebelum.z }, { x: sesudah.x, y: 0, z: sesudah.z }) : 0;
          const adaTransisi = aksi.transisi || adegan.transisi ||
            aksi.animasi === 'jalan' || aksi.animasi === 'lari' || aksi.ke;
          if (sebelum && lompat > 0.6 && !adaTransisi)
            tambahTemuan('Warning', 'posisi-tanpa-transisi',
              'adegan ' + no + ': pemeran "' + id + '" berpindah ' +
              lompat.toFixed(1) + ' satuan tanpa transisi/jalan (teleport)',
              { adegan: no, pemeran: id });
        }
        if (aksi.ke && id) {
          const tujuan = vec(aksi.ke, { x: 0, y: 0, z: 0 }, aksi.ke.length === 2);
          const dari = sesudah || sebelum;
          // tujuan di dalam penghalang = tidak tercapai
          let tujuanTertutup = false;
          for (const bb of penghalang)
            if (titikDalamAABBXZ(tujuan, bb, radiusBadan)) tujuanTertutup = true;
          if (typeof k.tujuanTercapai === 'function' &&
              k.tujuanTercapai(tujuan, id) === false) tujuanTertutup = true;
          if (tujuanTertutup)
            tambahTemuan('Error', 'tujuan-tak-tercapai',
              'adegan ' + no + ': tujuan pemeran "' + id + '" berada di dalam penghalang',
              { adegan: no, pemeran: id });
          else if (dari) {
            let terhalang = false;
            if (typeof k.jalurBebas === 'function')
              terhalang = k.jalurBebas(dari, tujuan, id) === false;
            else if (typeof k.cariJalur === 'function') {
              const jalur = k.cariJalur(dari, tujuan, id);
              terhalang = !jalur || jalur.ok === false;
            } else {
              for (const bb of penghalang)
                if (segmenKenaAABBXZ(dari, tujuan, bb, radiusBadan)) terhalang = true;
            }
            if (terhalang)
              tambahTemuan('Warning', 'jalur-terhalang',
                'adegan ' + no + ': jalur pemeran "' + id +
                '" ke tujuan terhalang penghalang',
                { adegan: no, pemeran: id });
          }
          sesudah = tujuan;
        }
        if ((aksi.animasi === 'jalan' || aksi.animasi === 'lari') && id) {
          const gerak = sebelum && sesudah ? jarak(
            { x: sebelum.x, y: 0, z: sebelum.z }, { x: sesudah.x, y: 0, z: sesudah.z }) : 0;
          if (!aksi.ke || gerak < 0.05)
            tambahTemuan('Warning', 'jalan-tidak-bergerak',
              'adegan ' + no + ': pemeran "' + id + '" animasi "' + aksi.animasi +
              '" tapi tidak berpindah tempat',
              { adegan: no, pemeran: id });
        }
        // objek pegangan / interaksi
        const refObjek = aksi.objek || aksi.ambil || aksi.pegang ||
          (aksi.interaksi && (aksi.interaksi.objek || aksi.interaksi.objekId));
        if (refObjek && !objekById.has(String(refObjek)) &&
            !propertiDikenal.has(String(refObjek)))
          tambahTemuan('Error', 'objek-pegangan-tidak-ada',
            'adegan ' + no + ': objek pegangan/interaksi "' + refObjek +
            '" tidak ditemukan di registri adegan',
            { adegan: no, pemeran: id, objek: String(refObjek) });
        if (aksi.properti && !propertiDikenal.has(String(aksi.properti)) &&
            !objekById.has(String(aksi.properti)))
          tambahTemuan('Error', 'objek-pegangan-tidak-ada',
            'adegan ' + no + ': properti "' + aksi.properti + '" tidak dikenal/tidak ada',
            { adegan: no, pemeran: id, objek: String(aksi.properti) });
        // tangan mencapai objek interaksi?
        const targetObjek = refObjek ? objekById.get(String(refObjek)) : null;
        if (targetObjek && sesudah && (aksi.interaksi || aksi.ambil || aksi.pegang)) {
          const bahu = { x: sesudah.x, y: sesudah.y + tinggiBahu, z: sesudah.z };
          const cek = cekJangkauan(bahu, titikInteraksiDunia(targetObjek),
            jangkauan / 2, jangkauan / 2);
          if (!cek.tercapai)
            tambahTemuan('Warning', 'tangan-tak-mencapai',
              'adegan ' + no + ': tangan pemeran "' + id + '" tidak mencapai objek "' +
              targetObjek.id + '" (kurang ' + cek.kekurangan.toFixed(2) + ' satuan)',
              { adegan: no, pemeran: id, objek: targetObjek.id });
        }
        if (id && sesudah) {
          posPemeran.set(id, sesudah);
          periksaTembus(id, sesudah);
          periksaKeluarFrame(id, sesudah);
        }
      }

      // dialog melebihi durasi (estimasi kecepatan bicara)
      for (const d of adegan.dialog || []) {
        for (const f of Object.keys(d))
          if (!FIELD_DIALOG.includes(f))
            tambahTemuan('Suggestion', 'properti-tak-dikenal',
              'adegan ' + no + ': field dialog tidak dikenal: "' + f + '"',
              { adegan: no, pemeran: d.pemeran });
        const teks = String(d.teks || '');
        const perlu = teks.length / kecepatanBicara;
        const jatah = angka(d.durasi, null);
        if (jatah != null && perlu > jatah + 0.15)
          tambahTemuan('Warning', 'dialog-melebihi-durasi',
            'adegan ' + no + ': dialog "' + (d.pemeran || '?') + '" butuh ~' +
            perlu.toFixed(1) + ' dtk tapi jatahnya ' + jatah.toFixed(1) + ' dtk',
            { adegan: no, pemeran: d.pemeran });
        if (durasiAdegan > 0 && angka(d.mulai, 0) + Math.max(jatah || 0, perlu) > durasiAdegan + 0.15)
          tambahTemuan('Warning', 'dialog-melebihi-durasi',
            'adegan ' + no + ': dialog "' + (d.pemeran || '?') +
            '" melewati akhir adegan (' + durasiAdegan + ' dtk)',
            { adegan: no, pemeran: d.pemeran });
      }

      // audio: tidak ditemukan (Warning saja) + event tumpuk
      const audioAdegan = [].concat(adegan.audio || [], adegan.suara || [],
        ai === 0 ? audioGlobal : []);
      const interval = [];
      for (const ev of audioAdegan) {
        const nama = ev && (ev.nama || ev.jenis || ev.file || ev.suara);
        if (nama) {
          let ada = null;
          if (typeof k.audioAda === 'function') ada = k.audioAda(nama);
          else if (Array.isArray(k.audioTersedia)) ada = k.audioTersedia.includes(nama);
          if (ada === false)
            tambahTemuan('Warning', 'audio-tidak-ditemukan',
              'adegan ' + no + ': audio "' + nama + '" tidak ditemukan',
              { adegan: no });
        }
        if (ev && typeof ev.mulai === 'number')
          interval.push({ nama: nama || '?', mulai: ev.mulai,
            selesai: ev.mulai + angka(ev.durasi, 1),
            kanal: ev.kanal || ev.jenis || 'utama' });
      }
      for (let i = 0; i < interval.length; i++)
        for (let j = i + 1; j < interval.length; j++) {
          const a = interval[i], b = interval[j];
          if (a.kanal === b.kanal && a.mulai < b.selesai && b.mulai < a.selesai)
            tambahTemuan('Warning', 'audio-tumpuk',
              'adegan ' + no + ': audio "' + a.nama + '" dan "' + b.nama +
              '" tumpuk di kanal ' + a.kanal, { adegan: no });
        }
    });

    const urutan = { Error: 0, Warning: 1, Suggestion: 2 };
    return temuan
      .map((t, i) => ({ t, i }))
      .sort((a, b) => (urutan[a.t.tingkat] - urutan[b.t.tingkat]) || (a.i - b.i))
      .map(x => x.t);
  }

  // ---------- modul: registri bawaan + fungsi murni ----------
  const bawaan = buatRegistri();
  const Interaksi = {
    VERSI, GRAVITASI, DIM, JENIS_FISIKA, PROPERTI_DIKENAL,
    buatRegistri,
    // registri bawaan (singleton)
    daftarObjek: bawaan.daftarObjek, objek: bawaan.objek,
    daftarSemua: bawaan.daftarSemua, hapusObjek: bawaan.hapusObjek,
    kosongkan: bawaan.kosongkan,
    daftarPemeran: bawaan.daftarPemeran, pemeran: bawaan.pemeran,
    aturTangan: bawaan.aturTangan,
    ambil: bawaan.ambil, letakkan: bawaan.letakkan, serahkan: bawaan.serahkan,
    bukaPintu: bawaan.bukaPintu, tutupPintu: bawaan.tutupPintu,
    bukaPayung: bawaan.bukaPayung, tutupPayung: bawaan.tutupPayung,
    bukaLaci: bawaan.bukaLaci, tutupLaci: bawaan.tutupLaci,
    buka: bawaan.buka, tutup: bawaan.tutup, radiusPayung: bawaan.radiusPayung,
    tarikKursi: bawaan.tarikKursi, dudukKursi: bawaan.dudukKursi,
    berdiriKursi: bawaan.berdiriKursi, sapu: bawaan.sapu,
    dorong: bawaan.dorong, momentum: bawaan.momentum,
    langkah: bawaan.langkah, perbarui: bawaan.perbarui,
    aturLingkungan: bawaan.aturLingkungan,
    snapshot: bawaan.snapshot, pulihkan: bawaan.pulihkan,
    // fungsi murni
    ikDuaTulang, cekJangkauan, targetTangan: (aksi, konteks) =>
      targetTangan(aksi, Object.assign({ registri: bawaan }, konteks || {})),
    posisiBahu, titikInteraksiDunia, aabbObjek, aabbPenghalang,
    sudutPintu, ujungPintu, bukaanPada, normalisasiObjek,
    formasiPercakapan, hindari,
    periksa: (naskah, konteks) => periksa(naskah,
      Object.assign({ objek: bawaan.daftarSemua() }, konteks || {})),
    jepit, lerp, halus,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Interaksi;
  global.Interaksi = Interaksi;
})(typeof window !== 'undefined' ? window : globalThis);
