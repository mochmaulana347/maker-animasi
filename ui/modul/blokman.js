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
    sprint: 'lari', run: 'lari', lari: 'lari',
    jump: 'lompat', lompat: 'lompat', sit: 'duduk', duduk: 'duduk',
    'interact-right': 'lambai', lambai: 'lambai', wave: 'lambai',
    'emote-yes': 'angguk', angguk: 'angguk',
    'emote-no': 'geleng', geleng: 'geleng',
  };
  const SEKALI = { lompat: .9, lambai: 1.6, angguk: 1.1, geleng: 1.1 };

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
      this.fase = Math.random() * 6.28;
      this.waktu = Math.random() * 10;
      this.amp = 0; this.condong = 0; this.dudukAmt = 0; this.aksiT = 0;
      this.kepalaLag = { x: 0, z: 0, vx: 0, vz: 0 };
      this.tujuan = null;
      this.kecepatanPutar = opsi.kecepatanPutar || 10;
    }

    setAnimasi(nama) {
      const a = ALIAS[nama] || 'idle';
      if (a !== this.animasi) { this.animasi = a; this.aksiT = 0; }
      this.saatIni = nama;
      return true;
    }
    mainkan(nama) { return this.setAnimasi(nama); }
    daftarAnimasi() { return Object.keys(ALIAS).map(nama => ({ nama, label: nama })); }
    jalanKe(x, z, opsi) {
      opsi = opsi || {};
      this.tujuan = { x, z, lari: !!opsi.lari,
        kecepatan: opsi.kecepatan || (opsi.lari ? 7 : 3.2), selesai: opsi.selesai || null };
      this.setAnimasi(this.tujuan.lari ? 'lari' : 'jalan');
      return this;
    }
    berhenti() { this.tujuan = null; this.setAnimasi('idle'); return this; }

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
      const lari = a === 'lari';
      const k = 1 - Math.pow(.002, dt);
      this.amp += ((bergerak ? 1 : 0) - this.amp) * k;
      this.condong += ((lari ? .34 : a === 'jalan' ? .13 : a === 'duduk' ? .06 : .02) - this.condong) * k;
      this.dudukAmt += ((a === 'duduk' ? 1 : 0) - this.dudukAmt) * k;
      if (bergerak) this.fase += dt * (lari ? 13.5 : 8.6);
      const f = this.fase, amp = this.amp;
      const ayun = Math.sin(f), ayun2 = Math.sin(f + Math.PI);

      let lompatY = 0, squash = 0, lenganAngkat = 0, angguk = 0, geleng = 0;
      if (SEKALI[a]) {
        this.aksiT += dt;
        const p = Math.min(1, this.aksiT / SEKALI[a]);
        if (a === 'lompat') {
          if (p < .22) squash = Math.sin(p / .22 * Math.PI) * .14;
          else if (p < .78) { const q = (p - .22) / .56; lompatY = Math.sin(q * Math.PI) * .85; squash = -Math.sin(q * Math.PI) * .08; lenganAngkat = Math.sin(q * Math.PI); }
          else squash = Math.sin((p - .78) / .22 * Math.PI) * .16;
        } else if (a === 'lambai') lenganAngkat = Math.min(1, p * 5) * Math.min(1, (1 - p) * 5);
        else if (a === 'angguk') angguk = Math.sin(p * Math.PI * 3) * .3 * (1 - p * .4);
        else if (a === 'geleng') geleng = Math.sin(p * Math.PI * 4) * .45 * (1 - p * .4);
        if (p >= 1 && !this.tujuan) this.setAnimasi('idle');
      }

      const pantul = Math.abs(Math.cos(f)) * .08 * amp;
      const napas = Math.sin(t * 2.1) * .015;
      this.akar.position.y = pantul + lompatY - this.dudukAmt * .62;
      this.akar.scale.set(1 + squash * .5, 1 - squash + pantul * .3 + napas, 1 + squash * .5);
      this.blob.scale.setScalar(1 - lompatY * .35);
      this.blob.material.opacity = .22 - lompatY * .1;

      this.pinggul.rotation.y = ayun * .14 * amp;
      this.pinggul.rotation.z = Math.sin(f) * .06 * amp + Math.sin(t * .9) * .015 * (1 - amp);
      this.pinggang.rotation.y = -ayun * .18 * amp;
      this.pinggang.rotation.x = this.condong + Math.sin(f * 2) * .03 * amp;
      this.pinggang.rotation.z = -Math.sin(f) * .045 * amp;

      const targetX = -this.condong * .55 + angguk + Math.sin(f * 2 + .7) * .05 * amp;
      const targetZ = Math.sin(f + .6) * .07 * amp + Math.sin(t * 1.3) * .04 * (1 - amp);
      const pegas = 90, redam = 11;
      this.kepalaLag.vx += ((targetX - this.kepalaLag.x) * pegas - this.kepalaLag.vx * redam) * dt;
      this.kepalaLag.vz += ((targetZ - this.kepalaLag.z) * pegas - this.kepalaLag.vz * redam) * dt;
      this.kepalaLag.x += this.kepalaLag.vx * dt;
      this.kepalaLag.z += this.kepalaLag.vz * dt;
      this.leher.rotation.x = this.kepalaLag.x;
      this.leher.rotation.z = this.kepalaLag.z;
      this.leher.rotation.y = geleng + Math.sin(t * .55) * .14 * (1 - amp) * (a === 'idle' ? 1 : 0);

      const ayunLengan = (lari ? .95 : .62) * amp;
      const idleAyun = Math.sin(t * 2.1) * .05;
      const duduk = this.dudukAmt;
      this.lenganKiri.bahu.rotation.x = ayun2 * ayunLengan + idleAyun - duduk * .55;
      this.lenganKanan.bahu.rotation.x = ayun * ayunLengan - idleAyun - duduk * .55 - lenganAngkat * 2.75;
      this.lenganKiri.bahu.rotation.z = .07 + Math.sin(f) * .04 * amp;
      this.lenganKanan.bahu.rotation.z = -.07 - Math.sin(f) * .04 * amp - lenganAngkat * .3;
      const sikuDasar = lari ? .95 : .38;
      this.lenganKiri.siku.rotation.x = -(sikuDasar * amp + .12 + Math.max(0, Math.sin(f + Math.PI - .8)) * .4 * amp) - duduk * .3;
      this.lenganKanan.siku.rotation.x = -(sikuDasar * amp + .12 + Math.max(0, Math.sin(f - .8)) * .4 * amp) - duduk * .3
        + (a === 'lambai' ? Math.sin(t * 11) * .55 * lenganAngkat - lenganAngkat * .25 : 0);
      this.lenganKiri.pergelangan.rotation.x = Math.sin(f - 1.4) * .25 * amp;
      this.lenganKanan.pergelangan.rotation.x = Math.sin(f + Math.PI - 1.4) * .25 * amp;

      const ayunKaki = (lari ? 1.05 : .68) * amp;
      const tekuk = faseKaki => Math.max(0, Math.sin(faseKaki - 2.2)) * (lari ? 1.5 : .85) * amp;
      this.kakiKiri.pangkal.rotation.x = ayun * ayunKaki - duduk * 1.45 - lompatY * .35;
      this.kakiKanan.pangkal.rotation.x = ayun2 * ayunKaki - duduk * 1.45 - lompatY * .15;
      this.kakiKiri.pangkal.rotation.z = .03;
      this.kakiKanan.pangkal.rotation.z = -.03;
      this.kakiKiri.lutut.rotation.x = tekuk(f) + duduk * 1.5 + lompatY * .8;
      this.kakiKanan.lutut.rotation.x = tekuk(f + Math.PI) + duduk * 1.5 + lompatY * .55;
      // pergelangan kaki: telapak menapak rata saat kontak, jinjit saat tolakan
      this.kakiKiri.pergelangan.rotation.x = -(this.kakiKiri.pangkal.rotation.x + this.kakiKiri.lutut.rotation.x) * .55 * amp;
      this.kakiKanan.pergelangan.rotation.x = -(this.kakiKanan.pangkal.rotation.x + this.kakiKanan.lutut.rotation.x) * .55 * amp;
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
