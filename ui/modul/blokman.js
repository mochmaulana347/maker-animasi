/*
 * Karakter BLOK ala Minecraft bersendi lengkap untuk Kota Luas.
 * Proporsi kotak Minecraft (kepala 8, badan 8x12x4, lengan/kaki 4x12x4
 * satuan piksel skin 64x64) tapi sendi lebih banyak: leher, pinggang,
 * bahu+siku+pergelangan, pinggul+lutut+pergelangan kaki.
 * Skin komunitas format 64x64 (bukan Steve/Alex resmi).
 * Gerakan lentur: ayunan berlawanan, pantulan, squash-stretch,
 * follow-through pegas kepala, easing antar pose.
 *
 * Pakai:
 *   <script src="blokman.js"></script>
 *   const b = await Blokman.muat('pink-hoodie', {tinggi:2.6});
 *   scene.add(b.grup); b.setAnimasi('jalan'); b.update(dt);
 * API kompatibel Stickman: grup/group, mainkan, jalanKe, berhenti.
 */
(function (global) {
  'use strict';
  if (!global.THREE) throw new Error('Blokman butuh THREE dimuat lebih dulu');
  const THREE = global.THREE;

  const SKINS = {
    'pink-hoodie':    { nama: 'Hoodie Pink',    berkas: 'girl-pink-hoodie-slim.png',          slim: true },
    'streetwear':     { nama: 'Streetwear',     berkas: 'boy-streetwear-hoodie-classic.png',  slim: false },
    'mekanik':        { nama: 'Mekanik',        berkas: 'boy-mechanic-classic.png',           slim: false },
    'petani':         { nama: 'Petani',         berkas: 'girl-cottagecore-farmer-slim.png',   slim: true },
    'kakek':          { nama: 'Kakek',          berkas: 'funny-grumpy-grandpa-classic.png',   slim: false },
    'baker':          { nama: 'Pembuat Roti',   berkas: 'cute-pastel-baker-slim.png',         slim: true },
    'skater-cowo':    { nama: 'Skater',         berkas: 'boy-skater-classic.png',             slim: false },
    'skater-cewe':    { nama: 'Skater Cewek',   berkas: 'girl-skater-slim.png',               slim: true },
    'gamer-cowo':     { nama: 'Gamer',          berkas: 'boy-gamer-headset-classic.png',      slim: false },
    'gamer-cewe':     { nama: 'Gamer Cewek',    berkas: 'girl-gamer-headset-slim.png',        slim: true },
    'pemadam':        { nama: 'Pemadam',        berkas: 'boy-firefighter-classic.png',        slim: false },
    'anak-sekolah':   { nama: 'Anak Sekolah',   berkas: 'anime-school-boy-classic.png',       slim: false },
    // pemeran lokal Indonesia (orisinal prosedural, lihat models/skins/buat-skin-lokal.py)
    'pak-rt':         { nama: 'Pak RT',         berkas: 'lokal-pak-rt.png',         slim: false },
    'bapak-ronda':    { nama: 'Bapak Ronda',    berkas: 'lokal-bapak-ronda.png',    slim: false },
    'bapak-warung':   { nama: 'Bapak Warung Kopi', berkas: 'lokal-bapak-warung.png', slim: false },
    'ibu-daster':     { nama: 'Ibu Daster',     berkas: 'lokal-ibu-daster.png',     slim: false },
    'ibu-kerudung':   { nama: 'Ibu Kerudung',   berkas: 'lokal-ibu-kerudung.png',   slim: false },
    'ibu-warung-hijab': { nama: 'Ibu Warung Hijab', berkas: 'lokal-ibu-warung-hijab.png', slim: false },
    'mas-ojol':       { nama: 'Mas Ojol',       berkas: 'lokal-mas-ojol.png',       slim: false },
    'satpam':         { nama: 'Satpam',         berkas: 'lokal-satpam.png',         slim: false },
    'petani-lokal':   { nama: 'Petani Lokal',   berkas: 'lokal-petani.png',         slim: false },
    'anak-sd':        { nama: 'Anak SD',        berkas: 'lokal-anak-sd.png',        slim: false },
    'anak-smp':       { nama: 'Anak SMP',       berkas: 'lokal-anak-smp.png',       slim: false },
    'mbak-kasir':     { nama: 'Mbak Kasir',     berkas: 'lokal-mbak-kasir.png',     slim: false },
    'kakek-sarung':   { nama: 'Kakek Sarung',   berkas: 'lokal-kakek-sarung.png',   slim: false },
    'nenek-kebaya':   { nama: 'Nenek Kebaya',   berkas: 'lokal-nenek-kebaya.png',   slim: false },
    'bapak-kantor':   { nama: 'Bapak Kantor',   berkas: 'lokal-bapak-kantor.png',   slim: false },
  };
  const ALIAS = {
    idle: 'idle', diam: 'idle', walk: 'jalan', jalan: 'jalan',
    sprint: 'lari', run: 'lari', lari: 'lari', ngobrol: 'ngobrol',
    jump: 'lompat', lompat: 'lompat', sit: 'duduk', duduk: 'duduk',
    'interact-right': 'lambai', lambai: 'lambai', wave: 'lambai',
    'emote-yes': 'angguk', angguk: 'angguk',
    'emote-no': 'geleng', geleng: 'geleng',
  };

  const texCache = new Map();
  function muatTekstur(url) {
    if (!texCache.has(url)) {
      texCache.set(url, new Promise((res, rej) => {
        new THREE.TextureLoader().load(url, t => {
          t.magFilter = THREE.NearestFilter;
          t.minFilter = THREE.NearestFilter;
          t.encoding = THREE.sRGBEncoding;
          t.generateMipmaps = false;
          res(t);
        }, undefined, rej);
      }));
    }
    return texCache.get(url);
  }

  // Kotak w,h,d (satuan piksel skin) dengan UV region skin di offset (ox,oy).
  // v0..v1 = potongan vertikal (untuk membagi lengan/kaki/badan di sendi).
  function kotakSkin(tex, w, h, d, ox, oy, v0, v1, skalaOverlay) {
    const s = skalaOverlay || 1;
    const geo = new THREE.BoxGeometry(w * s, h * s, d * s);
    const uv = geo.attributes.uv;
    // region tiap muka: [x, y, lebar, tinggi] dalam piksel skin
    const muka = [
      [ox + d + w, oy + d, d, h],       // +x kiri badan
      [ox, oy + d, d, h],               // -x kanan badan
      [ox + d, oy, w, d],               // +y atas
      [ox + d + w, oy, w, d],           // -y bawah
      [ox + d, oy + d, w, h],           // +z depan
      [ox + d + w + d, oy + d, w, h],   // -z belakang
    ];
    for (let f = 0; f < 6; f++) {
      const [rx, ry, rw, rh] = muka[f];
      for (let i = 0; i < 4; i++) {
        const idx = f * 4 + i;
        let u = uv.getX(idx), v = uv.getY(idx);
        // potongan vertikal hanya untuk muka samping/depan/belakang
        if (f !== 2 && f !== 3) v = v0 + v * (v1 - v0);
        uv.setXY(idx, (rx + u * rw) / 64, 1 - (ry + (1 - v) * rh) / 64);
      }
    }
    const mat = new THREE.MeshStandardMaterial({
      map: tex, roughness: .85, metalness: 0,
      transparent: !!skalaOverlay, alphaTest: skalaOverlay ? .1 : 0,
    });
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    return m;
  }

  // Wajah dinamis: digambar ulang tiap frame dari parameter
  // Gesture.parameterWajah (alis/mata/mulut/lirikan/air mata/dll),
  // di-blend halus antar ekspresi, berkedip otomatis, mulut bicara.
  //
  // Fitur digambar LANGSUNG ke tekstur skin karakter itu sendiri
  // (kanvas skin diperbesar 16x), BUKAN bidang tambalan terpisah:
  // warna kulit, tekstur piksel, dan pencahayaan/bayangan menyatu
  // persis dengan skin, rambut/kumis/kacamata bawaan tetap utuh.
  // Hanya sel fitur bawaan (alis/mata/mulut tengah) yang dibersihkan
  // sekali di awal dengan warna kulit asli hasil sampel skin.
  const SKALA_TEX = 16;                 // skin 64px -> kanvas 1024px
  const WAJAH_X = 8 * SKALA_TEX;        // muka depan kepala: piksel skin
  const WAJAH_Y = 8 * SKALA_TEX;        // (8,8)..(16,16) -> 128x128 kanvas
  const WAJAH_S = 8 * SKALA_TEX;
  function buatTeksturWajah(tex) {
    try {
      const img = tex && tex.image;
      if (!img || !img.width) return null;
      // baca piksel wajah asli 8x8
      const kecil = document.createElement('canvas'); kecil.width = kecil.height = 64;
      const gk = kecil.getContext('2d'); gk.drawImage(img, 0, 0, 64, 64);
      const data = gk.getImageData(8, 8, 8, 8).data;
      const sel = (x, y) => { const i = (y * 8 + x) * 4;
        return [data[i], data[i + 1], data[i + 2], data[i + 3]]; };
      // warna kulit dasar: mode dari jangkar dagu/pipi tengah yang
      // hampir selalu kulit (bukan rambut/kumis/kacamata), TANPA
      // dicerahkan — persis warna skin aslinya
      const jangkar = [[3, 7], [4, 7], [2, 7], [5, 7], [3, 3], [4, 3], [3, 4], [4, 4]];
      const hitung = new Map();
      for (const [x, y] of jangkar) {
        const c = sel(x, y);
        if (c[3] < 200 || c[0] + c[1] + c[2] < 180) continue;   // gelap = bukan kulit
        const kunci = c.slice(0, 3).join(',');
        hitung.set(kunci, (hitung.get(kunci) || 0) + 1);
      }
      let dasar = [232, 180, 140], terbanyak = 0;
      for (const [kunci, n] of hitung)
        if (n > terbanyak) { terbanyak = n; dasar = kunci.split(',').map(Number); }
      const miripKulit = c => c[3] > 200 && c[0] - c[2] >= 25 &&
        Math.hypot(c[0] - dasar[0], c[1] - dasar[1], c[2] - dasar[2]) < 95;
      // warna pengisi per kolom mengikuti gradasi dagu skin sendiri
      const warnaKolom = x => {
        const c = sel(x, 7);
        const pakai = miripKulit(c) ? c : dasar;
        return `rgb(${pakai[0]},${pakai[1]},${pakai[2]})`;
      };
      // kanvas dasar: skin diperbesar tanpa smoothing (piksel tetap
      // kotak khas Minecraft), fitur bawaan dibersihkan setempat
      const dasarKanvas = document.createElement('canvas');
      dasarKanvas.width = dasarKanvas.height = 64 * SKALA_TEX;
      const gd = dasarKanvas.getContext('2d');
      gd.imageSmoothingEnabled = false;
      gd.drawImage(img, 0, 0, 64 * SKALA_TEX, 64 * SKALA_TEX);
      const bersihkan = (x, y, paksa) => {
        if (!paksa && miripKulit(sel(x, y))) return;  // sudah kulit, biarkan
        gd.fillStyle = warnaKolom(x);
        gd.fillRect(WAJAH_X + x * SKALA_TEX, WAJAH_Y + y * SKALA_TEX,
          SKALA_TEX, SKALA_TEX);
      };
      for (let x = 1; x <= 6; x++) bersihkan(x, 2, false);       // alis bawaan
      for (const y of [3, 4]) for (const x of [1, 2, 5, 6]) bersihkan(x, y, true); // mata
      // skin komunitas matanya dua baris (baris 4-5), skin lokal
      // kumisnya di baris 5: bedakan dari sel putih mata yang pucat
      // keabu-abuan di pipi — kumis/jenggot tidak ikut terhapus
      const pipi = sel(1, 5), iris = sel(2, 5);
      const mataDuaBaris = (pipi[0] + pipi[1] + pipi[2] > 480 &&
        Math.max(pipi[0], pipi[1], pipi[2]) - Math.min(pipi[0], pipi[1], pipi[2]) < 45) ||
        iris[2] > iris[0] + 30 || iris[1] > iris[0] + 40;   // mata anime biru/hijau
      if (mataDuaBaris) for (const x of [1, 2, 5, 6]) bersihkan(x, 5, true);
      bersihkan(3, 6, true); bersihkan(4, 6, true);              // mulut tengah
      for (const x of [2, 5]) {                                   // sudut bibir lebar
        const c = sel(x, 6);
        if (!miripKulit(c) && c[0] - c[2] >= 25) bersihkan(x, 6, true);
      }
      // kanvas kerja yang dipakai material karakter
      const kanvas = document.createElement('canvas');
      kanvas.width = kanvas.height = 64 * SKALA_TEX;
      const g = kanvas.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.drawImage(dasarKanvas, 0, 0);
      const tekstur = new THREE.CanvasTexture(kanvas);
      tekstur.magFilter = THREE.NearestFilter;      // piksel skin tetap kotak
      tekstur.minFilter = THREE.LinearMipmapLinearFilter;
      tekstur.encoding = THREE.sRGBEncoding;
      tekstur.anisotropy = 4;
      return { tekstur, kanvas, dasarKanvas,
        kulit: `rgb(${dasar[0]},${dasar[1]},${dasar[2]})` };
    } catch (e) { return null; }
  }
  // Menggambar fitur wajah gaya PIKSEL KOTAK lembar referensi user:
  // mata persegi putih + pupil kotak gelap, kelopak garis atas, alis
  // piksel tebal miring, mulut piksel sederhana, rona pipi garis pink,
  // air mata biru blok, keringat tetes, urat marah. Semua bentuk
  // disnap ke grid 4px pada kotak 160x160 (8 sel skin x 20px), tanpa
  // lengkung/gradasi. Latar kulit asli skin tetap terlihat; `kulit`
  // hanya untuk kelopak mata, persis warna skin.
  function gambarWajah(g, p, t, kulit) {
    const jepit01 = v => Math.max(0, Math.min(1, v || 0));
    const snap = v => Math.round(v / 4) * 4;
    const kotak = (x, y, w, h, warna) => {
      g.fillStyle = warna;
      g.fillRect(snap(x), snap(y), Math.max(4, snap(w)), Math.max(4, snap(h)));
    };
    const goyang = p.gemetar > 0.03
      ? Math.round(Math.sin(t * 34) * 3 * p.gemetar / 4) * 4 : 0;
    g.save();
    g.translate(goyang, 0);

    // wajah pucat (pingsan/shock/mati): tint lavender di area wajah,
    // fitur tetap digambar di atasnya
    if (p.wajahPucat > 0.03) {
      const pucat = jepit01(p.wajahPucat);
      kotak(12, 40, 136, 104, `rgba(154,148,190,${0.14 * pucat})`);
      kotak(20, 44, 120, 96, `rgba(154,148,190,${0.2 * pucat})`);
      kotak(28, 48, 104, 88, `rgba(154,148,190,${0.22 * pucat})`);
    }

    // rona pipi: garis-garis pink miring ala lembar referensi
    if (p.rona > 0.03) {
      const warna = `rgba(244,114,150,${0.72 * jepit01(p.rona)})`;
      for (const sisi of [-1, 1]) {
        const cx = 80 + sisi * 48;
        for (let i = 0; i < 3; i++)
          for (let j = 0; j < 3; j++)
            kotak(cx - 14 + i * 12 + j * 4, 104 - j * 6, 10, 4, warna);
      }
    }
    // kantung mata lelah: garis piksel ungu-abu di bawah mata
    if (p.kantung > 0.03) {
      const warna = `rgba(96,76,104,${0.62 * jepit01(p.kantung)})`;
      for (const x of [40, 120]) {
        kotak(x - 14, 100, 28, 4, warna);
        kotak(x - 10, 104, 20, 4, warna);
      }
    }

    const mataY = 80, mataX = [40, 120];
    const buka = Math.max(0, Math.min(1.35, p.mataBuka));
    const kilau = jepit01(p.kilauMata == null ? 0.75 : p.kilauMata);
    for (let i = 0; i < 2; i++) {
      const x = mataX[i], dalam = i === 0 ? 1 : -1;
      if (p.mataX > 0.35) {
        // mata X (sakit/mati): dua garis piksel menyilang
        for (let k = -2; k <= 2; k++) {
          kotak(x + k * 6 - 4, mataY + k * 6 - 4, 8, 8, '#2a1c12');
          kotak(x + k * 6 - 4, mataY - k * 6 - 4, 8, 8, '#2a1c12');
        }
      } else if (p.mataSpiral > 0.35) {
        // mata spiral pusing: cincin kotak konsentris + titik tengah
        const warna = '#2a1c12';
        kotak(x - 16, mataY - 16, 32, 6, warna); kotak(x - 16, mataY + 10, 32, 6, warna);
        kotak(x - 16, mataY - 16, 6, 32, warna); kotak(x + 10, mataY - 16, 6, 32, warna);
        kotak(x - 8, mataY - 8, 16, 5, warna); kotak(x - 8, mataY + 4, 16, 5, warna);
        kotak(x - 8, mataY - 8, 5, 16, warna); kotak(x + 3, mataY - 8, 5, 16, warna);
        kotak(x - 3, mataY - 3, 6, 6, warna);
      } else if (p.mataSenyum > 0.55 && buka < 0.62) {
        // mata senyum melengkung: tangga piksel ^ terbalik (∩)
        const warna = '#2a1c12';
        kotak(x - 16, mataY + 2, 8, 6, warna); kotak(x + 8, mataY + 2, 8, 6, warna);
        kotak(x - 10, mataY - 5, 8, 6, warna); kotak(x + 2, mataY - 5, 8, 6, warna);
        kotak(x - 5, mataY - 10, 10, 6, warna);
      } else if (buka < 0.14) {
        // mata tertutup: garis piksel melengkung ke bawah (∪ tipis)
        const warna = '#2a1c12';
        kotak(x - 16, mataY - 4, 10, 6, warna); kotak(x + 6, mataY - 4, 10, 6, warna);
        kotak(x - 8, mataY + 1, 16, 6, warna);
      } else {
        // mata kotak referensi: putih persegi, pupil kotak gelap besar,
        // kelopak atas garis tebal; pantulan cahaya kotak kecil di pupil
        const w = 30;
        const h = Math.max(10, snap(12 + 24 * Math.min(1.15, buka)));
        const atas = mataY - h / 2;
        kotak(x - w / 2, atas, w, h, '#ffffff');
        const pupilW = p.mataPutih > 0.35 ? 8 : 15;
        const pupilH = Math.max(8, h - 8);
        const px = x + Math.round((p.lirikanX * 6) / 4) * 4;
        const py = mataY + Math.round((p.lirikanY * 5) / 4) * 4;
        kotak(px - pupilW / 2, py - pupilH / 2, pupilW, pupilH, '#241611');
        if (kilau > 0.08 && p.mataPutih <= 0.35) {
          kotak(px - pupilW / 2 + 2, py - pupilH / 2 + 2, 5, 5,
            `rgba(255,255,255,${0.95 * kilau})`);
          kotak(px + pupilW / 2 - 6, py + pupilH / 2 - 6, 4, 4,
            `rgba(255,255,255,${0.55 * kilau})`);
        }
        if (p.mataBintang > 0.35) {
          kotak(px - 3, py - 11, 6, 22, '#ffc107');
          kotak(px - 11, py - 3, 22, 6, '#ffc107');
          kotak(px - 4, py - 4, 8, 8, '#fff3c4');
        }
        // kelopak atas (kulit skin) + garis mata atas tebal
        const kelopak = Math.max(0, Math.min(0.82,
          0.08 - (buka - 1) * 0.55 + p.mataSempit * 0.42));
        if (kelopak > 0.04) kotak(x - w / 2, atas, w, h * kelopak, kulit);
        kotak(x - w / 2 - 2, atas + h * kelopak - 3, w + 4, 6, '#2a1c12');
        kotak(x - w / 2, atas + h - 3, w, 4, 'rgba(42,28,18,.5)');
      }
      // alis piksel tebal miring (tangga kotak mengikuti kemiringan)
      const ay = 54 - p.alisY * 10;
      const yDalam = ay + p.alisMiring * 10, yLuar = ay - p.alisMiring * 6;
      const tebal = 5 + (p.alisTebal == null ? 0.65 : p.alisTebal) * 4;
      for (let k = 0; k < 4; k++) {
        const f = k / 3;
        const bx = x - dalam * 16 + dalam * f * 30;
        const by = yLuar + (yDalam - yLuar) * f;
        kotak(bx - 5, by - tebal / 2, 11, tebal, 'rgba(43,28,18,.95)');
      }
    }

    // hidung piksel kecil + kerutan jijik/marah
    kotak(78, 96, 5, 10, 'rgba(122,74,48,.75)');
    kotak(74, 104, 13, 4, 'rgba(122,74,48,.75)');
    if (p.hidung > 0.05) {
      const warna = `rgba(122,74,48,${0.9 * jepit01(p.hidung)})`;
      for (const dy of [0, 7]) {
        kotak(64, 88 + dy, 12, 4, warna); kotak(74, 92 + dy, 12, 4, warna);
        kotak(84, 88 + dy, 12, 4, warna);
      }
    }

    // mulut piksel: senyum/cemberut tangga kotak, terbuka blok merah
    // tua + gigi putih blok + lidah pink; bentuk mengikuti lip-sync
    const getar = p.bibirGetar > 0.03
      ? Math.round(Math.sin(t * 42) * 2.4 * p.bibirGetar / 4) * 4 : 0;
    const mx = 80 + getar, my = 126 + snap((p.rahang || 0) * 5);
    const lebar = snap(16 + 26 * Math.max(0.25, p.mulutLebar));
    if (p.mulutBuka > 0.07) {
      const h = Math.max(8, snap(6 + 30 * p.mulutBuka));
      const lengkungY = snap(p.mulutLengkung * 6);
      kotak(mx - lebar / 2, my - lengkungY - h / 2, lebar, h, '#5d211c');
      kotak(mx - lebar / 2 + 4, my - lengkungY - h / 2 + 4,
        lebar - 8, Math.max(4, h - 8), '#7a2d24');
      if (p.gigi > 0.35) {
        const gh = Math.max(6, snap(h * 0.42));
        kotak(mx - lebar / 2 + 3, my - lengkungY - h / 2 + 2, lebar - 6, gh, '#ffffff');
        for (const fx of [-0.28, 0, 0.28])
          kotak(mx + fx * lebar - 2, my - lengkungY - h / 2 + 2, 4, gh,
            'rgba(150,150,150,.75)');
      }
      kotak(mx - lebar * 0.28, my - lengkungY + h * 0.18,
        lebar * 0.56, Math.max(5, h * 0.3), '#e86e7c');   // lidah dalam mulut
      kotak(mx - lebar / 2, my - lengkungY - h / 2 - 3, lebar, 5, '#4a1a16');
    } else {
      const l = p.mulutLengkung;
      const warna = '#6e2f24';
      const naik = snap(Math.abs(l) * 9);
      if (l >= 0.08) {           // senyum: tengah rendah, sudut naik
        kotak(mx - lebar / 2, my - naik, 9, 6, warna);
        kotak(mx + lebar / 2 - 9, my - naik, 9, 6, warna);
        kotak(mx - lebar / 4, my - naik / 2, lebar / 2, 6, warna);
        kotak(mx - 8, my + 2, 16, 6, warna);
      } else if (l <= -0.08) {   // cemberut: tengah tinggi, sudut turun
        kotak(mx - lebar / 2, my + naik - 4, 9, 6, warna);
        kotak(mx + lebar / 2 - 9, my + naik - 4, 9, 6, warna);
        kotak(mx - lebar / 4, my + naik / 2 - 4, lebar / 2, 6, warna);
        kotak(mx - 8, my - 6, 16, 6, warna);
      } else {                   // datar/serius: garis lurus piksel
        kotak(mx - lebar / 2, my - 3, lebar, 6, warna);
      }
      if (p.gigi > 0.5 && l > 0.25)   // menyeringai gigi blok
        kotak(mx - lebar / 2 + 4, my - naik + 5, lebar - 8, 7, '#ffffff');
    }
    // lidah menjulur (ekspresi menunjuk ala lembar referensi)
    if (p.lidah > 0.25) {
      kotak(mx - 9, my + 7, 18, 20 * jepit01(p.lidah), '#ef7d90');
      kotak(mx - 2, my + 9, 4, 15 * jepit01(p.lidah), '#d95d74');
    }
    // muntah hijau blok dari mulut
    if (p.muntah > 0.2) {
      const h = 38 * jepit01(p.muntah);
      kotak(mx - 14, my + 4, 28, h, '#7cb342');
      kotak(mx - 18, my + 4 + h - 8, 36, 9, '#689f38');
      kotak(mx - 7, my + 8, 6, h - 10, '#aed581');
    }

    // air mata biru mengalir blok dari mata
    if (p.airMata > 0.04) {
      const warna = `rgba(66,165,245,${0.94 * Math.min(1, p.airMata + .25)})`;
      for (const x of mataX) {
        const panjang = snap(24 + 58 * p.airMata);
        kotak(x - 7, mataY + 8, 14, panjang, warna);
        kotak(x - 3, mataY + 12, 5, Math.max(8, panjang - 14), 'rgba(187,222,251,.9)');
        const jatuh = snap(((t * 58 + x) % 42));
        kotak(x - 6, mataY + 14 + panjang + jatuh * 0.6, 12, 14, warna);
      }
    }
    // keringat tetes biru piksel
    if (p.keringat > 0.04) {
      const warna = `rgba(100,181,246,${0.96 * jepit01(p.keringat)})`;
      for (const [x, fase] of [[24, 0], [136, 22], [38, 40]]) {
        const y = 30 + snap(((t * 36 + fase) % 54));
        kotak(x - 3, y, 7, 10, warna);
        kotak(x - 6, y + 9, 13, 12, warna);
        kotak(x - 3, y + 12, 4, 6, 'rgba(227,242,253,.95)');
      }
    }
    // urat marah merah piksel di pelipis
    if (p.urat > 0.04) {
      const warna = `rgba(229,57,53,${0.96 * jepit01(p.urat)})`;
      const ux = 132, uy = 42, r = snap(8 + 10 * p.urat);
      kotak(ux - 3, uy - r, 7, r - 3, warna); kotak(ux - 3, uy + 4, 7, r - 3, warna);
      kotak(ux - r, uy - 3, r - 3, 7, warna); kotak(ux + 4, uy - 3, r - 3, 7, warna);
      kotak(ux - 5, uy - 5, 11, 11, '#ff7043');
    }
    g.restore();
  }

  class BlokKarakter {
    constructor(opsi) {
      opsi = opsi || {};
      const tex = opsi.tekstur;
      const slim = !!opsi.slim;
      const U = (opsi.tinggi || 2.6) / 32;   // 1 piksel skin dalam satuan dunia
      this.U = U;
      const aw = slim ? 3 : 4;               // lebar lengan

      this.group = new THREE.Group();
      this.grup = this.group;
      const akar = new THREE.Group();
      this.group.add(akar); this.akar = akar;

      const blob = new THREE.Mesh(new THREE.CircleGeometry(.5, 20),
        new THREE.MeshBasicMaterial({ color: 0x1c2a14, transparent: true, opacity: .22, depthWrite: false }));
      blob.rotation.x = -Math.PI / 2; blob.position.y = .03; blob.renderOrder = 1;
      this.group.add(blob); this.blob = blob;

      // tekstur per karakter: skin asli + wajah dinamis digambar ke
      // dalamnya, jadi seluruh badan tetap skin yang sama persis
      this.wajahInfo = buatTeksturWajah(tex);
      const texKarakter = this.wajahInfo ? this.wajahInfo.tekstur : tex;
      const K = (w, h, d, ox, oy, v0, v1, ov) => {
        const m = kotakSkin(texKarakter, w, h, d, ox, oy, v0 == null ? 0 : v0, v1 == null ? 1 : v1, ov);
        m.scale.setScalar(U);
        return m;
      };

      // pinggul (y=12px) -> badan bawah 4px -> pinggang -> badan atas 8px -> leher -> kepala 8px
      const pinggul = new THREE.Group(); pinggul.position.y = 12 * U; akar.add(pinggul);
      const badanBawah = K(8, 4, 4, 16, 16, 0, 4 / 12); badanBawah.position.y = 2 * U; pinggul.add(badanBawah);
      const badanBawahOv = K(8, 4, 4, 16, 32, 0, 4 / 12, 1.06); badanBawahOv.position.y = 2 * U; pinggul.add(badanBawahOv);
      const pinggang = new THREE.Group(); pinggang.position.y = 4 * U; pinggul.add(pinggang);
      const badanAtas = K(8, 8, 4, 16, 16, 4 / 12, 1); badanAtas.position.y = 4 * U; pinggang.add(badanAtas);
      const badanAtasOv = K(8, 8, 4, 16, 32, 4 / 12, 1, 1.06); badanAtasOv.position.y = 4 * U; pinggang.add(badanAtasOv);
      this.badanAtas = badanAtas;

      const leher = new THREE.Group(); leher.position.y = 8 * U; pinggang.add(leher);
      const kepala = new THREE.Group(); kepala.position.y = 4 * U; leher.add(kepala);
      kepala.add(K(8, 8, 8, 0, 0));
      kepala.add(K(8, 8, 8, 32, 0, 0, 1, 1.07));   // lapisan rambut/topi
      this.kulit = this.wajahInfo ? this.wajahInfo.kulit : '#e8b48c';
      const G0 = global.Gesture;
      this.wajahParams = G0 ? G0.parameterWajah('netral', 1) : {};
      this.wajahTarget = Object.assign({}, this.wajahParams);
      this.kedipT = 1.5 + Math.random() * 3; this.kedipFase = 0;
      this.propertiAktif = undefined; this.propertiObj = null;
      this.kepala = kepala; this.leher = leher;
      this.aksenKepala = global.Aksen ? global.Aksen.buat(0.52) : null;
      if (this.aksenKepala) {
        this.aksenKepala.grup.position.set(0.38, 0.58, 0.1);
        kepala.add(this.aksenKepala.grup);
      }

      // lengan: bahu di y badan atas, atas 6px + bawah 6px (siku di tengah)
      const buatLengan = (sisi, ox, oy, oxOv, oyOv) => {
        const bahu = new THREE.Group();
        bahu.position.set(sisi * (4 + aw / 2) * U, 7 * U, 0); pinggang.add(bahu);
        const atas = K(aw, 6, 4, ox, oy, 6 / 12, 1); atas.position.y = -3 * U; bahu.add(atas);
        const atasOv = K(aw, 6, 4, oxOv, oyOv, 6 / 12, 1, 1.08); atasOv.position.y = -3 * U; bahu.add(atasOv);
        const siku = new THREE.Group(); siku.position.y = -6 * U; bahu.add(siku);
        const bawah = K(aw, 6, 4, ox, oy, 0, 6 / 12); bawah.position.y = -3 * U; siku.add(bawah);
        const bawahOv = K(aw, 6, 4, oxOv, oyOv, 0, 6 / 12, 1.08); bawahOv.position.y = -3 * U; siku.add(bawahOv);
        const pergelangan = new THREE.Group(); pergelangan.position.y = -6 * U; siku.add(pergelangan);
        return { bahu, siku, pergelangan };
      };
      this.lenganKanan = buatLengan(-1, 40, 16, 40, 32);
      this.lenganKiri = buatLengan(1, 32, 48, 48, 48);

      // kaki: pangkal di pinggul, paha 6px + betis 6px
      const buatKaki = (sisi, ox, oy, oxOv, oyOv) => {
        const pangkal = new THREE.Group();
        pangkal.position.set(sisi * 2 * U, 0, 0); pinggul.add(pangkal);
        const paha = K(4, 6, 4, ox, oy, 6 / 12, 1); paha.position.y = -3 * U; pangkal.add(paha);
        const pahaOv = K(4, 6, 4, oxOv, oyOv, 6 / 12, 1, 1.08); pahaOv.position.y = -3 * U; pangkal.add(pahaOv);
        const lutut = new THREE.Group(); lutut.position.y = -6 * U; pangkal.add(lutut);
        const betis = K(4, 6, 4, ox, oy, 0, 6 / 12); betis.position.y = -3 * U; lutut.add(betis);
        const betisOv = K(4, 6, 4, oxOv, oyOv, 0, 6 / 12, 1.08); betisOv.position.y = -3 * U; lutut.add(betisOv);
        const pergelangan = new THREE.Group(); pergelangan.position.y = -6 * U; lutut.add(pergelangan);
        return { pangkal, lutut, pergelangan };
      };
      this.kakiKanan = buatKaki(-1, 4, 16, 4, 32);
      this.kakiKiri = buatKaki(1, 20, 48, 4, 52);
      this.pinggul = pinggul; this.pinggang = pinggang;

      this.saatIni = 'idle';
      this.animasi = 'idle';
      this.keadaan = { animasi: 'idle', postur: 'berdiri', gesture: null,
        gestureT: 0, gestureDurasi: 0, ekspresi: 'netral' };
      this.pose = global.Gesture ? global.Gesture.poseKosong() : {};
      this.fase = Math.random() * 6.28;
      this.waktu = Math.random() * 10;
      this.amp = 0; this.aksiT = 0;
      this.kepalaLag = { x: 0, z: 0, vx: 0, vz: 0 };
      this.tujuan = null;
      this.kecepatanPutar = opsi.kecepatanPutar || 10;
    }

    setAnimasi(nama) {
      const G = global.Gesture;
      if (G && G.POSTUR.includes(nama)) return this.setKeadaan({ postur: nama, animasi: 'idle' });
      if (G && (G.GESTURE[nama] || G.TAHAN.includes(nama))) {
        if (this.keadaan.gesture !== nama) this.aksiT = 0;
        return this.setKeadaan({ gesture: nama });
      }
      const a = ALIAS[nama] || 'idle';
      if (a === 'duduk') return this.setKeadaan({ postur: 'duduk', animasi: 'idle' });
      if (a !== this.animasi) { this.animasi = a; this.aksiT = 0; }
      this.keadaan.animasi = a;
      if (a === 'jalan' || a === 'lari') this.keadaan.postur = 'berdiri';
      this.saatIni = nama;
      return true;
    }
    // keadaan lengkap dari naskah: {animasi, postur, gesture, gestureT,
    // gestureDurasi, ekspresi}. gestureT diisi timeline maker supaya
    // deterministik; tanpa gestureT, timer internal yang jalan.
    setKeadaan(k) {
      Object.assign(this.keadaan, k || {});
      this.animasi = this.keadaan.animasi || 'idle';
      this.saatIni = this.keadaan.gesture || this.keadaan.postur || this.animasi;
      if (k && (k.ekspresi !== undefined || k.ekspresiIntensitas !== undefined || k.lirikan !== undefined || k.aksen !== undefined))
        this.setEkspresi(k.ekspresi !== undefined ? k.ekspresi : this.keadaan.ekspresi, k.ekspresiIntensitas, k.lirikan);
      return true;
    }
    setEkspresi(nama, intensitas, lirikan) {
      this.keadaan.ekspresi = nama || 'netral';
      if (intensitas !== undefined) this.keadaan.ekspresiIntensitas = intensitas;
      if (lirikan !== undefined) this.keadaan.lirikan = lirikan;
      const G = global.Gesture;
      if (G) this.wajahTarget = G.parameterWajah(this.keadaan.ekspresi,
        this.keadaan.ekspresiIntensitas == null ? 1 : this.keadaan.ekspresiIntensitas);
      return true;
    }
    setProperti(nama) {
      if (this.propertiAktif === nama) return true;
      this.propertiAktif = nama;
      if (this.propertiObj) { this.propertiObj.parent.remove(this.propertiObj); this.propertiObj = null; }
      if (nama && global.Properti) {
        this.propertiObj = global.Properti.buat(nama);
        if (this.propertiObj) {
          if (global.Properti.KENDARAAN.includes(nama)) this.group.add(this.propertiObj);
          else this.lenganKanan.pergelangan.add(this.propertiObj);
        }
      }
      return true;
    }
    mainkan(nama) { return this.setAnimasi(nama); }
    daftarAnimasi() {
      const G = global.Gesture;
      const daftar = Object.keys(ALIAS);
      if (G) daftar.push(...G.POSTUR, ...Object.keys(G.GESTURE), ...G.TAHAN);
      return [...new Set(daftar)].map(nama => ({ nama, label: nama }));
    }
    jalanKe(x, z, opsi) {
      opsi = opsi || {};
      this.tujuan = { x, z, lari: !!opsi.lari,
        kecepatan: opsi.kecepatan || (opsi.lari ? 4.2 : 2.3), selesai: opsi.selesai || null };
      this.setKeadaan({ postur: 'berdiri', gesture: null });
      this.setAnimasi(this.tujuan.lari ? 'lari' : 'jalan');
      return this;
    }
    berhenti() { this.tujuan = null; this.setKeadaan({ animasi: 'idle', postur: 'berdiri', gesture: null }); return this; }

    update(dt) {
      dt = Math.min(dt || 0, .05);
      this.waktu += dt;
      const t = this.waktu;

      if (this.tujuan) {
        const dx = this.tujuan.x - this.group.position.x;
        const dz = this.tujuan.z - this.group.position.z;
        const jarak = Math.hypot(dx, dz);
        const langkah = this.tujuan.kecepatan * dt;
        if (jarak <= Math.max(langkah, .05)) {
          this.group.position.x = this.tujuan.x;
          this.group.position.z = this.tujuan.z;
          const selesai = this.tujuan.selesai;
          this.tujuan = null; this.setAnimasi('idle');
          if (selesai) selesai(this);
        } else {
          const target = Math.atan2(dx, dz);
          let beda = target - this.group.rotation.y;
          while (beda > Math.PI) beda -= Math.PI * 2;
          while (beda < -Math.PI) beda += Math.PI * 2;
          this.group.rotation.y += beda * Math.min(1, this.kecepatanPutar * dt);
          this.group.position.x += dx / jarak * langkah;
          this.group.position.z += dz / jarak * langkah;
        }
      }

      const a = this.animasi;
      const bergerak = a === 'jalan' || a === 'lari';
      const k = 1 - Math.pow(.002, dt);
      this.amp += ((bergerak ? 1 : 0) - this.amp) * k;
      if (bergerak) this.fase += dt * (a === 'lari' ? 7.6 : 5.6); // kadens manusia: ~1,8 langkah/dtk jalan

      // timer gesture internal bila timeline tidak mengisi gestureT
      const G = global.Gesture;
      const keadaan = Object.assign({}, this.keadaan, { animasi: a });
      if (keadaan.gesture && keadaan.gestureT == null) {
        this.aksiT += dt;
        keadaan.gestureT = this.aksiT;
        const dur = keadaan.gestureDurasi || (G && G.GESTURE[keadaan.gesture]);
        if (dur && this.aksiT >= dur && !this.tujuan) {
          this.keadaan.gesture = null; keadaan.gesture = null; this.aksiT = 0;
        }
      }
      const target = G ? G.hitung(keadaan, t, this.fase, this.amp)
        : { akarY: 0, akarX: 0, akarRotX: 0, akarRotZ: 0, squash: 0 };
      // blend pose: transisi postur/gesture melebur, jalan tetap responsif
      const laju = (bergerak ? 22 : 5.4) * ((window.Cinematic && window.Cinematic.halus) || 1); // transisi pose pelan & lembut
      const b = 1 - Math.exp(-laju * dt);
      for (const kunci of Object.keys(target)) {
        if (this.pose[kunci] == null) this.pose[kunci] = 0;
        this.pose[kunci] += (target[kunci] - this.pose[kunci]) * b;
      }
      const P = this.pose;
      // --- koreksi fisik (v1.6): IK kaki stance-locked, IK tangan ke
      // titik kontak, keseimbangan CG, batas sendi. Pose gesture tetap
      // sumbernya; ini lapisan koreksi di atasnya. ---
      if (global.Fisik && keadaan.fisik) {
        const F = global.Fisik, fk = keadaan.fisik;
        if (fk.bergerak && fk.kecepatan > 0.05 && this.amp > 0.02) {
          P.akarY *= 0.55;   // bob dikecilkan: kaki stance harus menapak
          for (const [sisi, kk, lk, pk] of [[-1, 'kakiKiriX', 'lututKiriX', 'pergelanganKakiKiriX'],
                                            [1, 'kakiKananX', 'lututKananX', 'pergelanganKakiKananX']]) {
            const target = F.targetKaki(sisi, fk.jarakTempuh || 0, fk.kecepatan,
              fk.tanahDi || null);
            const ik = F.ikDuaSendi({ depan: target.z,
              atas: target.y - F.DIM.pinggulY - P.akarY });
            const w = Math.min(1, this.amp * 1.15);
            P[kk] += (ik.rotPangkalX - P[kk]) * w;
            P[lk] += (ik.rotSendiX - P[lk]) * w;
            P[pk] += ((-(P[kk] + P[lk]) * 0.85) - P[pk]) * w;  // telapak rata
            if (sisi < 0) this.kontakKiri = target.stance; else this.kontakKanan = target.stance;
          }
          const cg = F.pusatGravitasi({ kecepatan: fk.kecepatan,
            fase: (fk.jarakTempuh || 0) / Math.max(0.2, 2 * F.panjangLangkah(fk.kecepatan)) * Math.PI * 2,
            beban: !!keadaan.properti });
          P.badanZ += cg.x * 0.5;
          P.badanX += cg.z * 0.3;
          this.cgFisik = cg;
        }
        if (fk.tanganLokal) {
          const ikT = F.ikDuaSendi(fk.tanganLokal, F.DIM.lenganAtas, F.DIM.lenganBawah, -1);
          const w = fk.tanganBobot == null ? 0.88 : fk.tanganBobot;
          P.bahuKananX += (ikT.rotPangkalX - P.bahuKananX) * w;
          P.sikuKananX += (ikT.rotSendiX - P.sikuKananX) * w;
          if (fk.duaTangan) {
            P.bahuKiriX += (ikT.rotPangkalX - P.bahuKiriX) * w;
            P.sikuKiriX += (ikT.rotSendiX - P.sikuKiriX) * w;
            P.badanX += 0.14 * w;   // condong mendorong
          }
        }
        const terbatas = F.batasiSendi(P);
        Object.assign(P, terbatas.pose);
        this.sendiDilanggar = terbatas.dilanggar;
      }
      const lompatY = Math.max(0, P.akarY) * (keadaan.gesture === 'lompat' ? 1 : 0);
      this.akar.position.y = P.akarY;
      this.akar.position.x = P.akarX;
      this.akar.rotation.x = P.akarRotX;
      this.akar.rotation.z = P.akarRotZ;
      this.akar.scale.set(1 + P.squash * .5, 1 - P.squash, 1 + P.squash * .5);
      this.blob.scale.setScalar(1 - lompatY * .35);
      this.blob.material.opacity = .22 - lompatY * .1;
      this.blob.position.x = P.akarX;

      this.pinggul.rotation.y = -P.badanY * .8;
      this.pinggul.rotation.z = P.badanZ * .7;
      this.pinggang.rotation.y = P.badanY;
      this.pinggang.rotation.x = P.badanX;
      this.pinggang.rotation.z = P.badanZ;

      // kepala: pegas follow-through mengejar pose target
      const pegas = 42, redam = 10; // kepala tanpa overshoot lebay
      this.kepalaLag.vx += ((P.kepalaX - this.kepalaLag.x) * pegas - this.kepalaLag.vx * redam) * dt;
      this.kepalaLag.vz += ((P.kepalaZ - this.kepalaLag.z) * pegas - this.kepalaLag.vz * redam) * dt;
      this.kepalaLag.x += this.kepalaLag.vx * dt;
      this.kepalaLag.z += this.kepalaLag.vz * dt;
      this.leher.rotation.x = this.kepalaLag.x;
      this.leher.rotation.z = this.kepalaLag.z;
      this.leher.rotation.y = P.kepalaY;

      // lenganKiri di +X, lenganKanan di -X; .z pose = membuka ke luar
      this.lenganKiri.bahu.rotation.x = P.bahuKiriX;
      this.lenganKiri.bahu.rotation.z = P.bahuKiriZ;
      this.lenganKiri.siku.rotation.x = P.sikuKiriX;
      this.lenganKiri.pergelangan.rotation.x = P.pergelanganKiriX;
      this.lenganKanan.bahu.rotation.x = P.bahuKananX;
      this.lenganKanan.bahu.rotation.z = -P.bahuKananZ;
      this.lenganKanan.siku.rotation.x = P.sikuKananX;
      this.lenganKanan.pergelangan.rotation.x = P.pergelanganKananX;

      this.kakiKiri.pangkal.rotation.x = P.kakiKiriX;
      this.kakiKiri.pangkal.rotation.z = P.kakiKiriZ;
      this.kakiKiri.lutut.rotation.x = P.lututKiriX;
      this.kakiKiri.pergelangan.rotation.x = P.pergelanganKakiKiriX;
      this.kakiKanan.pangkal.rotation.x = P.kakiKananX;
      this.kakiKanan.pangkal.rotation.z = -P.kakiKananZ;
      this.kakiKanan.lutut.rotation.x = P.lututKananX;
      this.kakiKanan.pergelangan.rotation.x = P.pergelanganKakiKananX;

      // properti: dari naskah, atau otomatis mengikuti gesture
      const propMau = this.keadaan.properti !== undefined ? this.keadaan.properti
        : (G && keadaan.gesture ? G.PROPERTI_GESTURE[keadaan.gesture] || null : null);
      this.setProperti(propMau || null);

      if (this.aksenKepala && G) {
        this.aksenKepala.set(G.normalisasiAksen(this.keadaan.aksen,
          this.keadaan.ekspresi));
        this.aksenKepala.update(t);
      }
      // wajah dinamis: blend parameter, kedip, mulut bicara, lirikan
      const bw = 1 - Math.exp(-5.5 * dt);
      for (const kunci of Object.keys(this.wajahTarget)) {
        if (typeof this.wajahTarget[kunci] === 'number')
          this.wajahParams[kunci] = (this.wajahParams[kunci] || 0) +
            (this.wajahTarget[kunci] - (this.wajahParams[kunci] || 0)) * bw;
        else this.wajahParams[kunci] = this.wajahTarget[kunci];
      }
      if (this.wajahInfo) {
        this.kedipT -= dt;
        if (this.kedipT <= 0) { this.kedipFase = 0.17; this.kedipT = 2.1 + Math.random() * 3.2; }
        let kedip = 1;
        if (this.kedipFase > 0) {
          this.kedipFase -= dt;
          kedip = Math.max(0.05, Math.abs(this.kedipFase / 0.17 - 0.5) * 2);
        }
        const p = Object.assign({}, this.wajahParams);
        p.mataBuka *= kedip;
        const bicara = this.keadaan.bicara || a === 'ngobrol';
        if (!this.mulutBicara) this.mulutBicara =
          { mulutBuka: 0, mulutLebar: .8, gigi: 0, rahang: 0, pipi: 0 };
        const targetMulut = bicara && G
          ? G.bentukMulutBicara(this.keadaan.bicaraTeks, this.keadaan.bicaraProgres, t, this.keadaan.bicaraLevel)
          : { mulutBuka: 0, mulutLebar: p.mulutLebar, gigi: p.gigi, rahang: 0, pipi: 0 };
        const bm = 1 - Math.exp(-16 * dt);   // transisi bentuk mulut cepat tapi halus
        for (const k of Object.keys(targetMulut))
          this.mulutBicara[k] += (targetMulut[k] - this.mulutBicara[k]) * bm;
        if (bicara) {
          p.mulutBuka = Math.max(p.mulutBuka * .35, this.mulutBicara.mulutBuka);
          p.mulutLebar = this.mulutBicara.mulutLebar;
          p.gigi = this.mulutBicara.gigi;
          p.rahang = this.mulutBicara.rahang;
          p.rona = Math.min(1, p.rona + this.mulutBicara.pipi * .22);
          p.alisY += Math.sin(t * 3.2) * 0.06;      // alis ikut bicara
        }
        if (this.keadaan.lirikan) {
          p.lirikanX = this.keadaan.lirikan[0] || 0;
          p.lirikanY = this.keadaan.lirikan[1] || 0;
        } else {
          // mata hidup: lirikan mikro tidak beraturan, kepala tidak ikut
          p.lirikanX += Math.sin(t * 0.9 + Math.sin(t * 0.31) * 3) * 0.16;
          p.lirikanY += Math.sin(t * 0.63 + 1.7) * 0.08;
        }
        // pulihkan muka depan dari skin bersih, lalu gambar fitur
        // dinamis di atasnya — kulit asli tetap jadi latarnya
        const info = this.wajahInfo;
        const g = info.kanvas.getContext('2d');
        g.imageSmoothingEnabled = false;
        g.drawImage(info.dasarKanvas, WAJAH_X, WAJAH_Y, WAJAH_S, WAJAH_S,
          WAJAH_X, WAJAH_Y, WAJAH_S, WAJAH_S);
        g.save();
        g.beginPath(); g.rect(WAJAH_X, WAJAH_Y, WAJAH_S, WAJAH_S); g.clip();
        g.translate(WAJAH_X, WAJAH_Y);
        g.scale(WAJAH_S / 160, WAJAH_S / 160);
        gambarWajah(g, p, t, this.kulit);
        g.restore();
        info.tekstur.needsUpdate = true;
      }
    }
  }

  async function muat(varian, opsi) {
    opsi = opsi || {};
    const preset = SKINS[varian] || SKINS['pink-hoodie'];
    const base = opsi.basePath || 'models/skins/';
    const tex = await muatTekstur(opsi.skinUrl || (base + preset.berkas));
    const k = new BlokKarakter(Object.assign({}, opsi, { tekstur: tex, slim: preset.slim }));
    k.varian = varian; k.nama = preset.nama;
    return k;
  }
  function buatKarakterBlok(opsi) { return new BlokKarakter(opsi); }

  global.Blokman = { buatKarakterBlok, muat, SKINS, BlokKarakter };
})(typeof window !== 'undefined' ? window : globalThis);
