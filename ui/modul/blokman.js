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

  // Wajah dinamis: digambar ulang di kanvas tiap frame dari parameter
  // Gesture.parameterWajah (alis/mata/mulut/lirikan/air mata/dll),
  // di-blend halus antar ekspresi, berkedip otomatis, mulut bicara.
  function warnaKulitDari(tex) {
    try {
      const img = tex && tex.image;
      if (!img || !img.width) return '#e8b48c';
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, 64, 64);
      // titik pipi; ambil yang paling terang supaya tidak kena rambut/jenggot
      const titik = [[8, 12], [15, 12], [8, 13], [15, 13], [9, 13], [14, 13]];
      let terbaik = null, terang = -1;
      for (const [x, y] of titik) {
        const d = g.getImageData(x, y, 1, 1).data;
        if (d[3] > 200 && d[0] + d[1] + d[2] > terang) {
          terang = d[0] + d[1] + d[2]; terbaik = d;
        }
      }
      if (!terbaik) return '#e8b48c';
      const cerah = (v, target) => Math.min(255, Math.round(v * .92 + target * .22));
      return `rgb(${cerah(terbaik[0], 238)},${cerah(terbaik[1], 198)},${cerah(terbaik[2], 168)})`;
    } catch (e) { return '#e8b48c'; }
  }
  function gambarWajah(g, p, t, kulit) {
    const S = 160;
    g.clearRect(0, 0, S, S);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const mataY = 76, mataX = [55, 105];
    // tambal wajah skin supaya fitur dinamis menggantikan fitur bawaan
    g.fillStyle = kulit;
    g.beginPath();   // tambalan persegi membulat selebar wajah, bukan lingkaran
    if (g.roundRect) g.roundRect(14, 36, 132, 108, 30);
    else g.ellipse(80, 90, 66, 54, 0, 0, 7);
    g.fill();
    // rona pipi
    if (p.rona > 0.03) {
      g.fillStyle = `rgba(255,120,140,${0.42 * p.rona})`;
      for (const x of [36, 124]) { g.beginPath(); g.ellipse(x, 103, 12, 7.5, 0, 0, 7); g.fill(); }
    }
    // kantung mata lelah
    if (p.kantung > 0.03) {
      g.strokeStyle = `rgba(90,70,90,${0.5 * p.kantung})`; g.lineWidth = 3.4;
      for (const x of mataX) { g.beginPath(); g.arc(x, mataY + 5, 11.5, 0.4, Math.PI - 0.4); g.stroke(); }
    }
    // Mata natural anti-melotot: bentuk almond lebih kecil, iris besar
    // mengisi mata (putih hanya di sisi), kelopak atas menutup ~sepertiga
    // saat netral rileks; mata lebar penuh hanya kaget/takut intensitas
    // tinggi. Pantulan cahaya: highlight utama + pantulan kecil kedua,
    // arah konsisten dari kiri-atas, ikut bergerak halus dengan lirikan.
    const buka = Math.max(0, Math.min(1.3, p.mataBuka));
    const kilau = Math.max(0, Math.min(1, p.kilauMata == null ? 0.75 : p.kilauMata));
    for (let i = 0; i < 2; i++) {
      const x = mataX[i], dalam = i === 0 ? 1 : -1;
      if (p.mataSenyum > 0.55 && buka < 0.6) {
        g.strokeStyle = '#2a1c12'; g.lineWidth = 5;
        g.beginPath(); g.arc(x, mataY + 5, 10.5, Math.PI * 1.14, Math.PI * 1.86); g.stroke();
      } else if (buka < 0.14) {
        g.strokeStyle = '#2a1c12'; g.lineWidth = 4.4;
        g.beginPath(); g.arc(x, mataY - 3, 10.5, 0.3, Math.PI - 0.3); g.stroke();
      } else {
        const w = 11.5;                       // setengah lebar mata
        const h = 4.6 + 6.2 * buka;           // setengah tinggi penuh
        // fraksi kelopak atas: netral ~0.36, kaget ~0.06, lelah ~0.6
        const kelopak = Math.max(0.04, Math.min(0.86,
          0.36 - (buka - 1) * 0.95 + p.mataSempit * 0.3));
        const lidY = mataY - h + 2 * h * kelopak;
        const bentukMata = () => {            // almond: ujung runcing
          g.beginPath();
          g.moveTo(x - w, mataY);
          g.quadraticCurveTo(x - w * 0.35, mataY - h * 1.18, x, mataY - h);
          g.quadraticCurveTo(x + w * 0.55, mataY - h * 1.05, x + w, mataY - h * 0.12);
          g.quadraticCurveTo(x + w * 0.4, mataY + h * 0.95, x, mataY + h * 0.92);
          g.quadraticCurveTo(x - w * 0.55, mataY + h * 0.9, x - w, mataY);
          g.closePath();
        };
        g.save(); bentukMata(); g.clip();
        g.fillStyle = '#fdfaf4';              // putih mata, tidak dominan
        g.fillRect(x - w - 1, mataY - h - 2, 2 * w + 2, 2 * h + 4);
        // iris bergradasi: tepi gelap, bawah lebih terang
        const ix = x + p.lirikanX * 4.2, iy = mataY + 1 + p.lirikanY * 3.4;
        const ir = Math.min(7.4, h * 0.78);
        const grad = g.createRadialGradient(ix, iy + ir * 0.45, ir * 0.15, ix, iy, ir);
        grad.addColorStop(0, '#8a5a33');
        grad.addColorStop(0.55, '#5d3a1e');
        grad.addColorStop(1, '#2e1c0e');
        g.fillStyle = grad;
        g.beginPath(); g.ellipse(ix, iy, ir * 0.92, ir, 0, 0, 7); g.fill();
        g.strokeStyle = 'rgba(30,18,10,.8)'; g.lineWidth = 1.6;   // cincin iris
        g.beginPath(); g.ellipse(ix, iy, ir * 0.92, ir, 0, 0, 7); g.stroke();
        g.fillStyle = '#140d08';              // pupil jelas
        g.beginPath(); g.ellipse(ix, iy, ir * 0.44, ir * 0.5, 0, 0, 7); g.fill();
        // kilau basah permukaan mata (busur bawah iris)
        g.strokeStyle = `rgba(255,255,255,${0.28 * kilau})`; g.lineWidth = 2;
        g.beginPath(); g.ellipse(ix, iy, ir * 0.78, ir * 0.86, 0, 0.5, Math.PI - 0.5); g.stroke();
        // pantulan cahaya utama + pantulan kecil kedua (kiri-atas)
        g.fillStyle = `rgba(255,255,255,${0.95 * kilau})`;
        g.beginPath(); g.ellipse(ix - ir * 0.34, iy - ir * 0.42, 2.1, 2.5, -0.4, 0, 7); g.fill();
        g.fillStyle = `rgba(255,255,255,${0.6 * kilau})`;
        g.beginPath(); g.ellipse(ix + ir * 0.38, iy + ir * 0.34, 1.15, 1.15, 0, 0, 7); g.fill();
        // kelopak atas (kulit) menutup bagian atas mata
        g.fillStyle = kulit;
        g.fillRect(x - w - 1, mataY - h - 2, 2 * w + 2, lidY - (mataY - h - 2));
        // bayangan lembut di bawah kelopak
        const bayang = g.createLinearGradient(0, lidY, 0, lidY + 5);
        bayang.addColorStop(0, 'rgba(90,55,30,.30)');
        bayang.addColorStop(1, 'rgba(90,55,30,0)');
        g.fillStyle = bayang;
        g.fillRect(x - w - 1, lidY, 2 * w + 2, 5);
        g.restore();
        // garis mata atas tegas mengikuti tepi kelopak + garis bawah tipis
        g.strokeStyle = '#2a1c12'; g.lineWidth = 3.6;
        g.beginPath();
        g.moveTo(x - w, mataY + (lidY - mataY) * 0.35);
        g.quadraticCurveTo(x, lidY - h * 0.22, x + w, mataY - h * 0.12 + (lidY - mataY) * 0.3);
        g.stroke();
        g.strokeStyle = 'rgba(42,28,18,.45)'; g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x - w * 0.8, mataY + h * 0.62);
        g.quadraticCurveTo(x, mataY + h * 1.02, x + w * 0.8, mataY + h * 0.5);
        g.stroke();
      }
      // alis lebih ramping, sejajar mata baru
      const ay = 57 - p.alisY * 11;
      const yDalam = ay + p.alisMiring * 9, yLuar = ay - p.alisMiring * 5;
      g.strokeStyle = 'rgba(40,26,18,.92)'; g.lineWidth = 5.4;
      g.beginPath();
      g.moveTo(x - dalam * 13, yLuar);
      g.quadraticCurveTo(x, Math.min(yDalam, yLuar) - 3, x + dalam * 12, yDalam);
      g.stroke();
    }
    // hidung + kerutan
    g.strokeStyle = 'rgba(120,70,45,.8)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(80, 86); g.lineTo(77, 97); g.quadraticCurveTo(80, 100, 85, 98); g.stroke();
    if (p.hidung > 0.05) {
      g.strokeStyle = `rgba(120,70,45,${0.85 * p.hidung})`; g.lineWidth = 3.6;
      for (const dy of [0, 7]) {
        g.beginPath(); g.moveTo(68, 78 + dy); g.quadraticCurveTo(80, 83 + dy, 92, 78 + dy); g.stroke();
      }
    }
    // mulut
    const getar = p.bibirGetar > 0.03 ? Math.sin(t * 42) * 2.2 * p.bibirGetar : 0;
    const mx = 80 + getar, my = 118 + (p.rahang || 0) * 4.5;
    const lebar = 10 + 19 * p.mulutLebar;
    if (p.mulutBuka > 0.07) {
      const h = 4 + 25 * p.mulutBuka;
      const lengkungY = p.mulutLengkung * 8;
      g.fillStyle = '#6e2a24';
      g.beginPath();
      g.moveTo(mx - lebar, my - lengkungY);
      g.quadraticCurveTo(mx, my - h * 0.55 - lengkungY, mx + lebar, my - lengkungY);
      g.quadraticCurveTo(mx, my + h, mx - lebar, my - lengkungY);
      g.fill();
      if (p.gigi > 0.4) {
        g.fillStyle = '#fff';
        g.beginPath();
        g.moveTo(mx - lebar * .92, my - lengkungY - 1);
        g.quadraticCurveTo(mx, my - h * 0.5 - lengkungY, mx + lebar * .92, my - lengkungY - 1);
        g.lineTo(mx + lebar * .8, my + h * 0.24);
        g.quadraticCurveTo(mx, my + h * 0.4, mx - lebar * .8, my + h * 0.24);
        g.closePath(); g.fill();
        g.strokeStyle = 'rgba(160,160,160,.7)'; g.lineWidth = 2;
        for (const fx of [-0.45, 0, 0.45]) {
          g.beginPath(); g.moveTo(mx + fx * lebar, my - lengkungY);
          g.lineTo(mx + fx * lebar, my + h * 0.3); g.stroke();
        }
      }
      g.fillStyle = 'rgba(232,110,120,.9)';
      g.beginPath(); g.ellipse(mx, my + h * 0.62, lebar * .5, h * .26, 0, 0, 7); g.fill();
    } else {
      g.strokeStyle = '#7a352a'; g.lineWidth = 5;
      const l = p.mulutLengkung;
      g.beginPath();
      if (l >= 0) g.arc(mx, my - lebar * l * 0.75, lebar, 0.3, Math.PI - 0.3);
      else g.arc(mx, my + lebar * -l * 0.75 + 8, lebar, Math.PI + 0.35, Math.PI * 2 - 0.35);
      g.stroke();
    }
    // air mata mengalir
    if (p.airMata > 0.04) {
      g.fillStyle = `rgba(110,185,245,${0.92 * Math.min(1, p.airMata + .25)})`;
      for (const x of mataX) {
        const panjang = 26 + 52 * p.airMata;
        g.beginPath(); g.ellipse(x, mataY + 9 + panjang / 2, 4.2, panjang / 2, 0, 0, 7); g.fill();
        const jatuh = ((t * 55 + x) % 46);
        g.beginPath(); g.ellipse(x, mataY + 16 + panjang + jatuh * 0.7, 4, 6, 0, 0, 7); g.fill();
      }
    }
    // keringat
    if (p.keringat > 0.04) {
      g.fillStyle = `rgba(150,210,250,${0.95 * p.keringat})`;
      for (const [x, fase] of [[26, 0], [134, 22], [38, 40]]) {
        const y = 34 + ((t * 34 + fase) % 52);
        g.beginPath(); g.ellipse(x, y, 4.4, 7, 0.25, 0, 7); g.fill();
      }
    }
    // urat marah
    if (p.urat > 0.04) {
      g.strokeStyle = `rgba(220,60,50,${0.95 * p.urat})`; g.lineWidth = 5;
      const ux = 126, uy = 40, r = 11 * p.urat + 3;
      for (const a of [0.6, 2.2, 3.7, 5.3]) {
        g.beginPath();
        g.moveTo(ux + Math.cos(a) * 2, uy + Math.sin(a) * 2);
        g.quadraticCurveTo(ux + Math.cos(a + .5) * r * .7, uy + Math.sin(a + .5) * r * .7,
          ux + Math.cos(a) * r, uy + Math.sin(a) * r);
        g.stroke();
      }
    }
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

      const K = (w, h, d, ox, oy, v0, v1, ov) => {
        const m = kotakSkin(tex, w, h, d, ox, oy, v0 == null ? 0 : v0, v1 == null ? 1 : v1, ov);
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
      this.wajahKanvas = document.createElement('canvas');
      this.wajahKanvas.width = this.wajahKanvas.height = 160;
      this.wajahTekstur = new THREE.CanvasTexture(this.wajahKanvas);
      this.wajahTekstur.encoding = THREE.sRGBEncoding;
      this.wajahTekstur.anisotropy = 4;
      this.kulit = warnaKulitDari(tex);
      this.wajah = new THREE.Mesh(new THREE.PlaneGeometry(8 * U, 8 * U),
        new THREE.MeshBasicMaterial({ map: this.wajahTekstur, transparent: true, depthWrite: false, opacity: 0 }));
      this.wajah.position.z = 4.45 * U; this.wajah.renderOrder = 3;
      kepala.add(this.wajah);
      const G0 = global.Gesture;
      this.wajahParams = G0 ? G0.parameterWajah('netral', 1) : {};
      this.wajahTarget = Object.assign({}, this.wajahParams);
      this.wajahAlpha = 0; this.kedipT = 1.5 + Math.random() * 3; this.kedipFase = 0;
      this.propertiAktif = undefined; this.propertiObj = null;
      this.kepala = kepala; this.leher = leher;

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
      if (k && (k.ekspresi !== undefined || k.ekspresiIntensitas !== undefined || k.lirikan !== undefined))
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
        kecepatan: opsi.kecepatan || (opsi.lari ? 7 : 3.2), selesai: opsi.selesai || null };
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
      if (bergerak) this.fase += dt * (a === 'lari' ? 13.5 : 8.6);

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
      const laju = bergerak ? 26 : 7.5;
      const b = 1 - Math.exp(-laju * dt);
      for (const kunci of Object.keys(target)) {
        if (this.pose[kunci] == null) this.pose[kunci] = 0;
        this.pose[kunci] += (target[kunci] - this.pose[kunci]) * b;
      }
      const P = this.pose;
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
      const pegas = 90, redam = 11;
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

      // wajah dinamis: blend parameter, kedip, mulut bicara, lirikan
      const bw = 1 - Math.exp(-9 * dt);
      for (const kunci of Object.keys(this.wajahTarget))
        this.wajahParams[kunci] += (this.wajahTarget[kunci] - this.wajahParams[kunci]) * bw;
      const alphaMau = 1;
      this.wajahAlpha += (alphaMau - this.wajahAlpha) * (1 - Math.exp(-7 * dt));
      if (this.wajahAlpha > 0.01) {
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
          ? G.bentukMulutBicara(this.keadaan.bicaraTeks, this.keadaan.bicaraProgres, t)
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
          p.alisY += Math.sin(t * 4.6) * 0.14;      // alis ikut bicara
        }
        if (this.keadaan.lirikan) {
          p.lirikanX = this.keadaan.lirikan[0] || 0;
          p.lirikanY = this.keadaan.lirikan[1] || 0;
        }
        gambarWajah(this.wajahKanvas.getContext('2d'), p, t, this.kulit);
        this.wajahTekstur.needsUpdate = true;
        this.wajah.material.opacity = this.wajahAlpha;
      } else this.wajah.material.opacity = 0;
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
