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
    sprint: 'lari', run: 'lari', lari: 'lari',
    jump: 'lompat', lompat: 'lompat', sit: 'duduk', duduk: 'duduk',
    'interact-right': 'lambai', lambai: 'lambai', wave: 'lambai',
    'emote-yes': 'angguk', angguk: 'angguk',
    'emote-no': 'geleng', geleng: 'geleng',
  };
  const SEKALI = { lompat: .9, lambai: 1.6, angguk: 1.1, geleng: 1.1 };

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
        bola(.1, kulit, 0, -.44, 0, siku);                    // tangan
        return { bahu, siku };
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
        const sepatu = bola(.13, garis, 0, -.6, .07, lutut);
        sepatu.scale.set(.12, .09, .2);
        return { pangkal, lutut };
      };
      this.kakiKiri = buatKaki(-1);
      this.kakiKanan = buatKaki(1);
      this.pinggul = pinggul; this.dada = dada;

      this.saatIni = 'idle';
      this.animasi = 'idle';
      this.fase = Math.random() * 6.28;      // fase langkah
      this.waktu = Math.random() * 10;       // jam lokal (idle beda-beda)
      this.amp = 0;                          // amplitudo gerak 0..1 (easing)
      this.condong = 0;                      // condong badan ke depan
      this.dudukAmt = 0;
      this.aksiT = 0;                        // timer aksi sekali jalan
      this.kepalaLag = { x: 0, z: 0, vx: 0, vz: 0 }; // pegas follow-through kepala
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
    daftarAnimasi() {
      return Object.keys(ALIAS).map(nama => ({ nama, label: nama }));
    }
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

      // target parameter per animasi, di-easing supaya transisi lentur
      const a = this.animasi;
      const bergerak = a === 'jalan' || a === 'lari';
      const lari = a === 'lari';
      const k = 1 - Math.pow(.002, dt);            // easing cepat tapi halus
      this.amp += ((bergerak ? 1 : 0) - this.amp) * k;
      this.condong += ((lari ? .34 : a === 'jalan' ? .13 : a === 'duduk' ? .06 : .02) - this.condong) * k;
      this.dudukAmt += ((a === 'duduk' ? 1 : 0) - this.dudukAmt) * k;
      if (bergerak) this.fase += dt * (lari ? 13.5 : 8.6);
      const f = this.fase, amp = this.amp;
      const ayun = Math.sin(f), ayun2 = Math.sin(f + Math.PI);

      // aksi sekali jalan
      let lompatY = 0, squash = 0, lenganAngkat = 0, angguk = 0, geleng = 0;
      if (SEKALI[a]) {
        this.aksiT += dt;
        const p = Math.min(1, this.aksiT / SEKALI[a]);
        if (a === 'lompat') {
          if (p < .22) squash = Math.sin(p / .22 * Math.PI) * .16;                    // ancang-ancang
          else if (p < .78) { const q = (p - .22) / .56; lompatY = Math.sin(q * Math.PI) * .85; squash = -Math.sin(q * Math.PI) * .1; lenganAngkat = Math.sin(q * Math.PI); }
          else squash = Math.sin((p - .78) / .22 * Math.PI) * .18;                    // mendarat
        } else if (a === 'lambai') lenganAngkat = Math.min(1, p * 5) * Math.min(1, (1 - p) * 5);
        else if (a === 'angguk') angguk = Math.sin(p * Math.PI * 3) * .3 * (1 - p * .4);
        else if (a === 'geleng') geleng = Math.sin(p * Math.PI * 4) * .45 * (1 - p * .4);
        if (p >= 1 && !this.tujuan) this.setAnimasi('idle');
      }

      // badan: pantulan langkah + napas idle + squash & stretch
      const pantul = Math.abs(Math.cos(f)) * .09 * amp;
      const napas = Math.sin(t * 2.1) * .018;
      this.akar.position.y = pantul + lompatY - this.dudukAmt * .62;
      const sy = 1 - squash + pantul * .35 + napas;
      const dasarSkala = this.group.userData.skalaDasar || (this.group.userData.skalaDasar = this.akar.scale.x);
      this.akar.scale.set(dasarSkala * (1 + squash * .55), dasarSkala * sy, dasarSkala * (1 + squash * .55));
      this.blob.scale.setScalar(1 - lompatY * .35);
      this.blob.material.opacity = .22 - lompatY * .1;

      // pinggul & dada berlawanan (counter-rotation), miring mengikuti langkah
      this.pinggul.rotation.y = ayun * .16 * amp;
      this.pinggul.rotation.z = Math.sin(f) * .07 * amp + Math.sin(t * .9) * .02 * (1 - amp);
      this.dada.rotation.y = -ayun * .2 * amp;
      this.dada.rotation.x = this.condong + Math.sin(f * 2) * .03 * amp;
      this.dada.rotation.z = -Math.sin(f) * .05 * amp;
      this.torso.scale.set(1 + napas * 1.6, 1, 1 + napas * 1.6);

      // kepala: pegas follow-through mengejar gerakan badan + goyang idle
      const targetX = -this.condong * .55 + angguk + Math.sin(f * 2 + .7) * .05 * amp;
      const targetZ = Math.sin(f + .6) * .08 * amp + Math.sin(t * 1.3) * .045 * (1 - amp);
      const pegas = 90, redam = 11;
      this.kepalaLag.vx += ((targetX - this.kepalaLag.x) * pegas - this.kepalaLag.vx * redam) * dt;
      this.kepalaLag.vz += ((targetZ - this.kepalaLag.z) * pegas - this.kepalaLag.vz * redam) * dt;
      this.kepalaLag.x += this.kepalaLag.vx * dt;
      this.kepalaLag.z += this.kepalaLag.vz * dt;
      this.leher.rotation.x = this.kepalaLag.x;
      this.leher.rotation.z = this.kepalaLag.z;
      this.leher.rotation.y = geleng + Math.sin(t * .55) * .14 * (1 - amp) * (a === 'idle' ? 1 : 0);

      // lengan: ayun berlawanan kaki, siku menekuk dengan lag (follow-through)
      const ayunLengan = (lari ? .95 : .62) * amp;
      const idleAyun = Math.sin(t * 2.1) * .06;
      const duduk = this.dudukAmt;
      this.lenganKiri.bahu.rotation.x = ayun2 * ayunLengan + idleAyun - duduk * .55;
      this.lenganKanan.bahu.rotation.x = ayun * ayunLengan - idleAyun - duduk * .55
        - lenganAngkat * 2.75;
      this.lenganKiri.bahu.rotation.z = .16 + Math.sin(f) * .05 * amp;
      this.lenganKanan.bahu.rotation.z = -.16 - Math.sin(f) * .05 * amp - lenganAngkat * .35;
      const sikuDasar = lari ? .95 : .38;
      this.lenganKiri.siku.rotation.x = -(sikuDasar * amp + .14 + Math.max(0, Math.sin(f + Math.PI - .8)) * .4 * amp) - duduk * .3;
      this.lenganKanan.siku.rotation.x = -(sikuDasar * amp + .14 + Math.max(0, Math.sin(f - .8)) * .4 * amp) - duduk * .3
        + (a === 'lambai' ? Math.sin(t * 11) * .55 * lenganAngkat - lenganAngkat * .25 : 0);

      // kaki: ayun + lutut menekuk saat kaki mengayun ke depan
      const ayunKaki = (lari ? 1.05 : .68) * amp;
      const tekuk = (faseKaki) => Math.max(0, Math.sin(faseKaki - 2.2)) * (lari ? 1.5 : .85) * amp;
      this.kakiKiri.pangkal.rotation.x = ayun * ayunKaki - duduk * 1.45 - lompatY * .35;
      this.kakiKanan.pangkal.rotation.x = ayun2 * ayunKaki - duduk * 1.45 - lompatY * .15;
      this.kakiKiri.pangkal.rotation.z = .05;
      this.kakiKanan.pangkal.rotation.z = -.05;
      this.kakiKiri.lutut.rotation.x = tekuk(f) + duduk * 1.5 + lompatY * .8;
      this.kakiKanan.lutut.rotation.x = tekuk(f + Math.PI) + duduk * 1.5 + lompatY * .55;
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
