/*
 * Karakter STICKMAN prosedural untuk Kota Luas / animasi MP4.
 * Kepala bulat, badan tabung lentur, lengan-kaki bersendi.
 * Animasi hidup: ayunan berlawanan, pantulan badan, squash & stretch
 * halus, follow-through ujung lengan/kaki, easing antar pose.
 * Tanpa model eksternal — murni geometri Three.js r128.
 *
 * Pakai:
 *   <script src="stickman.js"></script>
 *   const s = Stickman.buatKarakterStickman({ warna: 0xe94f64, celana: 0x2c3e50, aksesori: 'pita' });
 *   scene.add(s.grup);
 *   s.setAnimasi('jalan');       // idle|jalan|lari|lompat|duduk|lambai|angguk|geleng
 *   s.update(dt);                // tiap frame
 * API kompatibel KarakterLowPoly: group, mainkan('walk'|'sprint'|...),
 * jalanKe(x,z), berhenti(), saatIni, tujuan, update(dt).
 */
(function (global) {
  'use strict';
  if (!global.THREE) throw new Error('Stickman butuh THREE (three.min.js r128) dimuat lebih dulu');
  const THREE = global.THREE;

  const matCache = new Map();
  const MAT = c => {
    if (!matCache.has(c)) matCache.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: .75, metalness: 0 }));
    return matCache.get(c);
  };
  const sphereGeo = new THREE.SphereGeometry(1, 18, 14);
  function bola(r, c, x, y, z, parent) {
    const m = new THREE.Mesh(sphereGeo, MAT(c));
    m.scale.setScalar(r); m.position.set(x, y, z);
    m.castShadow = true; parent.add(m); return m;
  }
  // tabung dari titik asal memanjang ke -Y sepanjang len (anggota badan)
  function tabung(r, len, c, parent) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r * .82, r, len, 10), MAT(c));
    m.position.y = -len / 2; m.castShadow = true; parent.add(m); return m;
  }

  const VARIAN = {
    'female-a': { nama: 'Stickman Merah', warna: 0xe94f64, celana: 0x2c3e50, aksesori: 'pita', kulit: 0xfff3e0 },
    'female-d': { nama: 'Stickman Teal', warna: 0x12a3a3, celana: 0x5e4b8b, aksesori: 'rambut', kulit: 0xf6cfa5 },
    'male-a':   { nama: 'Stickman Biru', warna: 0x3b6ea5, celana: 0x37474f, aksesori: 'topi', kulit: 0xfff3e0 },
    'worker':   { nama: 'Stickman Pekerja', warna: 0xf39c12, celana: 0x2e5e8c, aksesori: 'helm', kulit: 0xf6cfa5 },
  };
  const ALIAS = {
    idle: 'idle', diam: 'idle', walk: 'jalan', jalan: 'jalan',
    sprint: 'lari', run: 'lari', lari: 'lari', ngobrol: 'ngobrol',
    jump: 'lompat', lompat: 'lompat', sit: 'duduk', duduk: 'duduk',
    'interact-right': 'lambai', lambai: 'lambai', wave: 'lambai',
    'emote-yes': 'angguk', angguk: 'angguk',
    'emote-no': 'geleng', geleng: 'geleng',
  };

  class StickmanKarakter {
    constructor(opsi) {
      opsi = opsi || {};
      this.warna = opsi.warna != null ? opsi.warna : 0xe94f64;
      this.celana = opsi.celana != null ? opsi.celana : 0x2c3e50;
      const kulit = opsi.kulit != null ? opsi.kulit : 0xfff3e0;
      const garis = opsi.garis != null ? opsi.garis : 0x22262b;
      const skala = (opsi.tinggi || 2.6) / 2.66;

      this.group = new THREE.Group();
      this.grup = this.group;
      const akar = new THREE.Group();          // pantulan + squash
      akar.scale.setScalar(skala);
      this.group.add(akar); this.akar = akar;

      // bayangan kontak
      const blob = new THREE.Mesh(new THREE.CircleGeometry(.52, 20),
        new THREE.MeshBasicMaterial({ color: 0x1c2a14, transparent: true, opacity: .22, depthWrite: false }));
      blob.rotation.x = -Math.PI / 2; blob.position.y = .03; blob.renderOrder = 1;
      this.group.add(blob); this.blob = blob;

      // pinggul -> dada -> kepala (rantai lentur)
      const pinggul = new THREE.Group(); pinggul.position.y = 1.28; akar.add(pinggul);
      bola(.21, this.celana, 0, .02, 0, pinggul).scale.set(.24, .19, .2);
      const dada = new THREE.Group(); dada.position.y = .1; pinggul.add(dada);
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(.21, .26, .72, 14), MAT(this.warna));
      torso.position.y = .36; torso.castShadow = true; dada.add(torso);
      bola(.21, this.warna, 0, .72, 0, dada).scale.set(.23, .17, .2);   // bahu
      bola(.26, this.warna, 0, .02, 0, dada).scale.set(.27, .16, .22);  // ujung baju
      this.torso = torso;

      const leher = new THREE.Group(); leher.position.y = .82; dada.add(leher);
      const kepala = new THREE.Group(); kepala.position.y = .3; leher.add(kepala);
      bola(.34, kulit, 0, 0, 0, kepala);
      // wajah: mata + senyum (menghadap +Z)
      bola(.045, garis, -.12, .05, .315, kepala);
      bola(.045, garis, .12, .05, .315, kepala);
      const senyum = new THREE.Mesh(new THREE.TorusGeometry(.13, .028, 8, 16, Math.PI * .8), MAT(garis));
      senyum.position.set(0, -.06, .31); senyum.rotation.z = Math.PI * 1.1; kepala.add(senyum);
      this.mulut = senyum;
      const buatAlis = sisi => {
        const alis = new THREE.Mesh(new THREE.BoxGeometry(.15, .032, .02), MAT(garis));
        alis.position.set(sisi * .12, .17, .325); kepala.add(alis); return alis;
      };
      this.alisKiri = buatAlis(1); this.alisKanan = buatAlis(-1);
      const buatAirMata = sisi => {
        const am = bola(.035, 0x78bef0, sisi * .12, -.08, .32, kepala);
        am.scale.set(.035, .09, .02); am.visible = false; return am;
      };
      this.airMataKiri = buatAirMata(1); this.airMataKanan = buatAirMata(-1);
      bola(.07, 0xffa8b8, -.2, -.08, .27, kepala).scale.set(.07, .05, .03); // pipi
      bola(.07, 0xffa8b8, .2, -.08, .27, kepala).scale.set(.07, .05, .03);
      this.kepala = kepala; this.leher = leher;

      // aksesori kepala sederhana
      const aks = opsi.aksesori;
      if (aks === 'pita') {
        bola(.11, 0xffcf3f, -.24, .3, 0, kepala).scale.set(.16, .09, .06);
        bola(.11, 0xffcf3f, .24, .3, 0, kepala).scale.set(.16, .09, .06);
        bola(.08, 0xe94f64, 0, .32, 0, kepala);
      } else if (aks === 'rambut') {
        const rm = bola(.36, 0x4a2c1a, 0, .09, -.05, kepala); rm.scale.set(.36, .3, .36);
        bola(.15, 0x4a2c1a, 0, .38, -.18, kepala); // sanggul
      } else if (aks === 'topi') {
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(.42, .44, .06, 18), MAT(0x274b7a));
        brim.position.y = .2; brim.castShadow = true; kepala.add(brim);
        const atas = new THREE.Mesh(new THREE.CylinderGeometry(.3, .33, .26, 16), MAT(0x3b6ea5));
        atas.position.y = .34; atas.castShadow = true; kepala.add(atas);
      } else if (aks === 'helm') {
        const helm = bola(.38, 0xffcf3f, 0, .1, 0, kepala); helm.scale.set(.38, .27, .38);
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(.44, .46, .05, 18), MAT(0xf39c12));
        brim.position.y = .12; kepala.add(brim);
      }

      // lengan: bahu -> siku -> tangan
      const buatLengan = sisi => {
        const bahu = new THREE.Group(); bahu.position.set(sisi * .33, .66, 0); dada.add(bahu);
        bola(.11, this.warna, 0, 0, 0, bahu);                 // lengan baju
        tabung(.075, .42, kulit, bahu);
        const siku = new THREE.Group(); siku.position.y = -.42; bahu.add(siku);
        bola(.08, kulit, 0, 0, 0, siku);
        tabung(.065, .4, kulit, siku);
        const pergelangan = new THREE.Group(); pergelangan.position.y = -.42; siku.add(pergelangan);
        bola(.1, kulit, 0, -.05, 0, pergelangan);             // tangan
        return { bahu, siku, pergelangan };
      };
      this.lenganKiri = buatLengan(-1);
      this.lenganKanan = buatLengan(1);

      // kaki: pangkal -> lutut -> sepatu
      const buatKaki = sisi => {
        const pangkal = new THREE.Group(); pangkal.position.set(sisi * .15, -.04, 0); pinggul.add(pangkal);
        tabung(.105, .58, this.celana, pangkal);
        const lutut = new THREE.Group(); lutut.position.y = -.58; pangkal.add(lutut);
        bola(.09, this.celana, 0, 0, 0, lutut);
        tabung(.08, .56, kulit, lutut);
        const pergelangan = new THREE.Group(); pergelangan.position.y = -.58; lutut.add(pergelangan);
        const sepatu = bola(.13, garis, 0, -.03, .07, pergelangan);
        sepatu.scale.set(.12, .09, .2);
        return { pangkal, lutut, pergelangan };
      };
      this.kakiKiri = buatKaki(-1);
      this.kakiKanan = buatKaki(1);
      this.pinggul = pinggul; this.dada = dada;

      this.saatIni = 'idle';
      this.animasi = 'idle';
      this.keadaan = { animasi: 'idle', postur: 'berdiri', gesture: null,
        gestureT: 0, gestureDurasi: 0, ekspresi: 'netral' };
      this.pose = global.Gesture ? global.Gesture.poseKosong() : {};
      this.fase = Math.random() * 6.28;      // fase langkah
      this.waktu = Math.random() * 10;       // jam lokal (idle beda-beda)
      this.amp = 0;                          // amplitudo gerak 0..1 (easing)
      this.aksiT = 0;                        // timer aksi sekali jalan
      this.kepalaLag = { x: 0, z: 0, vx: 0, vz: 0 }; // pegas follow-through kepala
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
    setKeadaan(k) {
      Object.assign(this.keadaan, k || {});
      this.animasi = this.keadaan.animasi || 'idle';
      this.saatIni = this.keadaan.gesture || this.keadaan.postur || this.animasi;
      if (k && k.ekspresi !== undefined) this.setEkspresi(k.ekspresi);
      return true;
    }
    setEkspresi(nama) {
      if (this.keadaan.ekspresi === (nama || 'netral') && this._ekspresiTerpasang) return true;
      this._ekspresiTerpasang = true;
      this.keadaan.ekspresi = nama || 'netral';
      const sedih = nama === 'sedih' || nama === 'menangis' || nama === 'lelah';
      // mulut: senyum melengkung ke atas, sedih terbalik, kaget mengecil bulat
      this.mulut.rotation.z = sedih ? Math.PI * 0.1 : Math.PI * 1.1;
      this.mulut.position.y = sedih ? -.17 : -.06;
      this.mulut.scale.setScalar(nama === 'kaget' ? .45 : 1);
      this.alisKiri.rotation.z = sedih ? -0.55 : nama === 'kaget' ? 0.15 : 0.08;
      this.alisKanan.rotation.z = sedih ? 0.55 : nama === 'kaget' ? -0.15 : -0.08;
      this.alisKiri.position.y = this.alisKanan.position.y = nama === 'kaget' ? .22 : .17;
      const am = nama === 'sedih' || nama === 'menangis';
      this.airMataKiri.visible = this.airMataKanan.visible = am;
      const panjang = nama === 'menangis' ? .16 : .09;
      this.airMataKiri.scale.y = this.airMataKanan.scale.y = panjang;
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
      const laju = bergerak ? 26 : 7.5;
      const b = 1 - Math.exp(-laju * dt);
      for (const kunci of Object.keys(target)) {
        if (this.pose[kunci] == null) this.pose[kunci] = 0;
        this.pose[kunci] += (target[kunci] - this.pose[kunci]) * b;
      }
      const P = this.pose;
      const lompatY = Math.max(0, P.akarY) * (keadaan.gesture === 'lompat' ? 1 : 0);
      const dasarSkala = this.group.userData.skalaDasar || (this.group.userData.skalaDasar = this.akar.scale.x);
      this.akar.position.y = P.akarY;
      this.akar.position.x = P.akarX;
      this.akar.rotation.x = P.akarRotX;
      this.akar.rotation.z = P.akarRotZ;
      this.akar.scale.set(dasarSkala * (1 + P.squash * .55),
        dasarSkala * (1 - P.squash), dasarSkala * (1 + P.squash * .55));
      this.blob.scale.setScalar(1 - lompatY * .35);
      this.blob.material.opacity = .22 - lompatY * .1;
      this.blob.position.x = P.akarX;

      this.pinggul.rotation.y = -P.badanY * .8;
      this.pinggul.rotation.z = P.badanZ * .7;
      this.dada.rotation.y = P.badanY;
      this.dada.rotation.x = P.badanX;
      this.dada.rotation.z = P.badanZ;
      const napas = Math.sin(t * 2.1) * .018;
      this.torso.scale.set(1 + napas * 1.6, 1, 1 + napas * 1.6);

      const pegas = 90, redam = 11;
      this.kepalaLag.vx += ((P.kepalaX - this.kepalaLag.x) * pegas - this.kepalaLag.vx * redam) * dt;
      this.kepalaLag.vz += ((P.kepalaZ - this.kepalaLag.z) * pegas - this.kepalaLag.vz * redam) * dt;
      this.kepalaLag.x += this.kepalaLag.vx * dt;
      this.kepalaLag.z += this.kepalaLag.vz * dt;
      this.leher.rotation.x = this.kepalaLag.x;
      this.leher.rotation.z = this.kepalaLag.z;
      this.leher.rotation.y = P.kepalaY;

      // stickman: lenganKanan/kakiKanan di +X (kiri karakter), sebaliknya -X
      this.lenganKanan.bahu.rotation.x = P.bahuKiriX;
      this.lenganKanan.bahu.rotation.z = P.bahuKiriZ + .07;
      this.lenganKanan.siku.rotation.x = P.sikuKiriX;
      this.lenganKanan.pergelangan.rotation.x = P.pergelanganKiriX;
      this.lenganKiri.bahu.rotation.x = P.bahuKananX;
      this.lenganKiri.bahu.rotation.z = -P.bahuKananZ - .07;
      this.lenganKiri.siku.rotation.x = P.sikuKananX;
      this.lenganKiri.pergelangan.rotation.x = P.pergelanganKananX;

      this.kakiKanan.pangkal.rotation.x = P.kakiKiriX;
      this.kakiKanan.pangkal.rotation.z = P.kakiKiriZ;
      this.kakiKanan.lutut.rotation.x = P.lututKiriX;
      this.kakiKanan.pergelangan.rotation.x = P.pergelanganKakiKiriX;
      this.kakiKiri.pangkal.rotation.x = P.kakiKananX;
      this.kakiKiri.pangkal.rotation.z = -P.kakiKananZ;
      this.kakiKiri.lutut.rotation.x = P.lututKananX;
      this.kakiKiri.pergelangan.rotation.x = P.pergelanganKakiKananX;
    }
  }

  function buatKarakterStickman(opsi) { return new StickmanKarakter(opsi); }
  // kompatibel KarakterLowPoly.muat(varian, {tinggi, warna, celana, aksesori})
  async function muat(varian, opsi) {
    opsi = opsi || {};
    const preset = VARIAN[varian] || VARIAN['female-a'];
    const k = new StickmanKarakter(Object.assign({}, preset, opsi));
    k.varian = varian; k.nama = preset.nama;
    return k;
  }

  global.Stickman = { buatKarakterStickman, muat, VARIAN, StickmanKarakter };
})(typeof window !== 'undefined' ? window : globalThis);
