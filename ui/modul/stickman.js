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
      // wajah gaya piksel kotak: mata persegi putih + pupil kotak
      const kotakMesh = (w, h, d, c, x, y, z) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), MAT(c));
        m.position.set(x, y, z); kepala.add(m); return m;
      };
      this.mataKanan = kotakMesh(.105, .105, .025, 0xffffff, -.115, .05, .315);
      this.mataKiri = kotakMesh(.105, .105, .025, 0xffffff, .115, .05, .315);
      this.pupilKanan = kotakMesh(.052, .07, .028, garis, -.115, .05, .33);
      this.pupilKiri = kotakMesh(.052, .07, .028, garis, .115, .05, .33);
      this.mataXMesh = [];
      for (const sisi of [-1, 1]) for (const sudut of [.78, -.78]) {
        const m = kotakMesh(.13, .026, .025, garis, sisi * .115, .05, .335);
        m.rotation.z = sudut; m.visible = false; this.mataXMesh.push(m);
      }
      this.mataSpiralMesh = [];
      for (const sisi of [-1, 1]) {
        const grup = new THREE.Group(); grup.position.set(sisi * .115, .05, .335);
        for (const [w, h, x, y] of [[.12,.02,0,.055],[.12,.02,0,-.055],[.02,.12,-.055,0],[.02,.12,.055,0],
          [.07,.016,0,.03],[.07,.016,0,-.03],[.016,.07,-.03,0],[.016,.07,.03,0]]) {
          const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, .02), MAT(garis));
          m.position.set(x, y, 0); grup.add(m);
        }
        grup.visible = false; kepala.add(grup); this.mataSpiralMesh.push(grup);
      }
      const buatKilau = (r, x, y) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(r * 2, r * 2, .012),
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .9 }));
        m.position.set(x, y, .348); kepala.add(m); return m;
      };
      // highlight utama kiri-atas + pantulan kecil kedua kanan-bawah
      this.kilauKanan = buatKilau(.016, -.13, .072);
      this.kilauKiri = buatKilau(.016, .1, .072);
      this.kilauKecilKanan = buatKilau(.009, -.098, .032);
      this.kilauKecilKiri = buatKilau(.009, .132, .032);
      // mulut terbuka (tertawa/kaget/bicara) + gigi
      this.mulutBukaMesh = kotakMesh(.16, .1, .03, 0x6e2a24, 0, -.13, .3);
      this.mulutBukaMesh.scale.set(.1, .05, .03); this.mulutBukaMesh.visible = false;
      this.gigiMesh = new THREE.Mesh(new THREE.BoxGeometry(.13, .045, .02), MAT(0xffffff));
      this.gigiMesh.position.set(0, -.09, .325); this.gigiMesh.visible = false; kepala.add(this.gigiMesh);
      // hidung kerut, keringat, urat marah, kantung mata
      this.hidungKerut = [];
      for (const dy of [0, .045]) {
        const hk = new THREE.Mesh(new THREE.BoxGeometry(.15, .018, .015), MAT(0x9a6a4a));
        hk.position.set(0, .0 + dy, .335); hk.visible = false; kepala.add(hk); this.hidungKerut.push(hk);
      }
      this.keringatMesh = kotakMesh(.045, .075, .03, 0x64b5f6, .3, .18, .22);
      this.keringatMesh.scale.set(1, 1, 1); this.keringatMesh.visible = false;
      this.uratMesh = new THREE.Group(); this.uratMesh.position.set(.24, .24, .28); kepala.add(this.uratMesh);
      for (const a of [.6, 2.2, 3.7, 5.3]) {
        const u = new THREE.Mesh(new THREE.BoxGeometry(.09, .022, .015), MAT(0xdc3c32));
        u.position.set(Math.cos(a) * .045, Math.sin(a) * .045, 0); u.rotation.z = a;
        this.uratMesh.add(u);
      }
      this.uratMesh.visible = false;
      this.kantungMesh = [];
      for (const sisi of [-1, 1]) {
        const km = kotakMesh(.11, .018, .02, 0x8a7a8a, sisi * .115, -.035, .315);
        km.visible = false;
        kepala.add(km); this.kantungMesh.push(km);
      }
      // mulut tertutup piksel: lima segmen kotak membentuk lengkung tangga
      this.mulutSegmen = [];
      for (let i = 0; i < 5; i++) {
        const m = kotakMesh(.055, .026, .025, 0x6e2f24, (i - 2) * .052, -.12, .325);
        this.mulutSegmen.push(m);
      }
      this.mulut = this.mulutSegmen[2];
      this.lidahMesh = kotakMesh(.07, .09, .025, 0xef7d90, 0, -.2, .325);
      this.lidahMesh.visible = false;
      this.muntahMesh = kotakMesh(.11, .16, .025, 0x7cb342, 0, -.24, .325);
      this.muntahMesh.visible = false;
      const buatAlis = sisi => {
        const alis = new THREE.Mesh(new THREE.BoxGeometry(.13, .026, .02), MAT(garis));
        alis.position.set(sisi * .115, .155, .325); kepala.add(alis); return alis;
      };
      this.alisKiri = buatAlis(1); this.alisKanan = buatAlis(-1);
      const buatAirMata = sisi => {
        const am = kotakMesh(.05, .18, .025, 0x42a5f5, sisi * .115, -.08, .32);
        am.visible = false; return am;
      };
      this.airMataKiri = buatAirMata(1); this.airMataKanan = buatAirMata(-1);
      this.pipiKanan = kotakMesh(.11, .035, .02, 0xf48fb1, -.2, -.08, .285);
      this.pipiKiri = kotakMesh(.11, .035, .02, 0xf48fb1, .2, -.08, .285);
      this.kepala = kepala; this.leher = leher;
      this.aksenKepala = global.Aksen ? global.Aksen.buat(0.5) : null;
      if (this.aksenKepala) {
        this.aksenKepala.grup.position.set(.3, .5, .08);
        kepala.add(this.aksenKepala.grup);
      }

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
      const G0 = global.Gesture;
      this.wajahParams = G0 ? G0.parameterWajah('netral', 1) : {};
      this.wajahTarget = Object.assign({}, this.wajahParams);
      this.kedipT = 1.5 + Math.random() * 3; this.kedipFase = 0;
      this.propertiAktif = undefined; this.propertiObj = null;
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
          // lenganKiri stickman = sisi kanan karakter (tangan gesture utama)
          if (global.Properti.KENDARAAN.includes(nama)) this.group.add(this.propertiObj);
          else this.lenganKiri.pergelangan.add(this.propertiObj);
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

      const pegas = 42, redam = 10; // kepala tanpa overshoot lebay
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

      // properti otomatis mengikuti gesture / naskah
      const propMau = this.keadaan.properti !== undefined ? this.keadaan.properti
        : (G && keadaan.gesture ? G.PROPERTI_GESTURE[keadaan.gesture] || null : null);
      this.setProperti(propMau || null);

      // wajah dinamis: blend parameter, kedip, lirikan, mulut bicara
      const bw = 1 - Math.exp(-5.5 * dt);
      for (const kunci of Object.keys(this.wajahTarget)) {
        if (typeof this.wajahTarget[kunci] === 'number')
          this.wajahParams[kunci] = (this.wajahParams[kunci] || 0) +
            (this.wajahTarget[kunci] - (this.wajahParams[kunci] || 0)) * bw;
        else this.wajahParams[kunci] = this.wajahTarget[kunci];
      }
      if (this.aksenKepala && G) {
        this.aksenKepala.set(G.normalisasiAksen(this.keadaan.aksen,
          this.keadaan.ekspresi));
        this.aksenKepala.update(t);
      }
      const p = Object.assign({}, this.wajahParams);
      this.kedipT -= dt;
      if (this.kedipT <= 0) { this.kedipFase = 0.17; this.kedipT = 2.1 + Math.random() * 3.2; }
      if (this.kedipFase > 0) {
        this.kedipFase -= dt;
        p.mataBuka *= Math.max(0.05, Math.abs(this.kedipFase / 0.17 - 0.5) * 2);
      }
      const bicara = this.keadaan.bicara || a === 'ngobrol';
      if (!this.mulutBicara) this.mulutBicara =
        { mulutBuka: 0, mulutLebar: .8, gigi: 0, rahang: 0, pipi: 0 };
      const targetMulut = bicara && G
        ? G.bentukMulutBicara(this.keadaan.bicaraTeks, this.keadaan.bicaraProgres, t, this.keadaan.bicaraLevel)
        : { mulutBuka: 0, mulutLebar: p.mulutLebar, gigi: p.gigi, rahang: 0, pipi: 0 };
      const bm = 1 - Math.exp(-16 * dt);
      for (const k of Object.keys(targetMulut))
        this.mulutBicara[k] += (targetMulut[k] - this.mulutBicara[k]) * bm;
      if (bicara) {
        p.mulutBuka = Math.max(p.mulutBuka * .35, this.mulutBicara.mulutBuka);
        p.mulutLebar = this.mulutBicara.mulutLebar;
        p.gigi = this.mulutBicara.gigi;
        p.rahang = this.mulutBicara.rahang;
        p.rona = Math.min(1, p.rona + this.mulutBicara.pipi * .22);
        p.alisY += Math.sin(t * 3.2) * 0.06;
      }
      if (this.keadaan.lirikan) {
        p.lirikanX = this.keadaan.lirikan[0] || 0;
        p.lirikanY = this.keadaan.lirikan[1] || 0;
      } else {
        p.lirikanX += Math.sin(t * 0.9 + Math.sin(t * 0.31) * 3) * 0.16;
        p.lirikanY += Math.sin(t * 0.63 + 1.7) * 0.08;
      }
      const buka = Math.max(0.03, Math.min(1.35, p.mataBuka));
      const kilau = Math.max(0, Math.min(1, p.kilauMata == null ? 0.75 : p.kilauMata));
      const mataKhusus = p.mataX > 0.35 || p.mataSpiral > 0.35;
      this.mataXMesh.forEach(m => m.visible = p.mataX > 0.35);
      this.mataSpiralMesh.forEach(m => m.visible = p.mataSpiral > 0.35);
      for (const [mata, pupil, kilauBesar, kilauKecil, sisi] of [
        [this.mataKiri, this.pupilKiri, this.kilauKiri, this.kilauKecilKiri, 1],
        [this.mataKanan, this.pupilKanan, this.kilauKanan, this.kilauKecilKanan, -1]]) {
        const senyumMata = p.mataSenyum > 0.55 && buka < 0.62;
        const ex = sisi * .115 + p.lirikanX * .018;
        const ey = .05 - p.lirikanY * .016;
        mata.visible = pupil.visible = !mataKhusus;
        mata.position.x = sisi * .115; mata.position.y = .05;
        mata.scale.set(1, senyumMata ? .18 : Math.max(.12, Math.min(1.18, .28 + buka * .72)), 1);
        pupil.position.x = ex; pupil.position.y = ey;
        pupil.scale.set(p.mataPutih > .35 ? .45 : 1,
          senyumMata ? .15 : Math.max(.15, Math.min(1.1, buka)), 1);
        const tampak = !mataKhusus && !senyumMata && buka > 0.16;
        kilauBesar.visible = kilauKecil.visible = tampak && kilau > 0.05;
        if (tampak) {
          kilauBesar.position.set(ex - .014, ey + .018, .348);
          kilauBesar.scale.setScalar(.55 + .55 * kilau);
          kilauBesar.material.opacity = .35 + .6 * kilau;
          kilauKecil.position.set(ex + .016, ey - .016, .348);
          kilauKecil.scale.setScalar(.55 + .55 * kilau);
          kilauKecil.material.opacity = .25 + .5 * kilau;
        }
      }
      const ay = .155 + p.alisY * .065;
      this.alisKiri.position.y = ay; this.alisKanan.position.y = ay;
      this.alisKiri.rotation.z = -p.alisMiring * .62;
      this.alisKanan.rotation.z = p.alisMiring * .62;
      const getar = p.bibirGetar > 0.03 ? Math.sin(t * 42) * .008 * p.bibirGetar : 0;
      if (p.mulutBuka > 0.07) {
        this.mulutSegmen.forEach(m => m.visible = false);
        this.mulutBukaMesh.visible = true;
        this.mulutBukaMesh.position.x = getar;
        this.mulutBukaMesh.position.y = -.1 - p.mulutBuka * .05 - (p.rahang || 0) * .035;
        this.mulutBukaMesh.scale.set(.45 + p.mulutLebar * .75, .25 + p.mulutBuka * 1.05, 1);
        this.gigiMesh.visible = p.gigi > 0.35;
        this.gigiMesh.position.x = getar;
        this.gigiMesh.position.y = this.mulutBukaMesh.position.y + .025 + p.mulutBuka * .035;
        this.gigiMesh.scale.x = .6 + p.mulutLebar * .6;
      } else {
        this.mulutSegmen.forEach(m => m.visible = true);
        this.mulutBukaMesh.visible = false;
        this.gigiMesh.visible = p.gigi > 0.5 && p.mulutLengkung > 0.25;
        this.gigiMesh.position.x = getar; this.gigiMesh.position.y = -.105;
        this.gigiMesh.scale.x = .6 + p.mulutLebar * .6;
        const l = p.mulutLengkung;
        this.mulutSegmen.forEach((m, i) => {
          const f = (i - 2) / 2;
          m.position.x = getar + f * .105 * Math.max(.35, p.mulutLebar);
          m.position.y = -.125 + (l >= 0 ? (Math.abs(f) * .045 * l) : (-Math.abs(f) * .04 * -l + .025 * -l));
          m.scale.x = .55 + p.mulutLebar * .55;
        });
      }
      this.lidahMesh.visible = p.lidah > 0.25;
      this.muntahMesh.visible = p.muntah > 0.2;
      const am = p.airMata > 0.04;
      this.airMataKiri.visible = this.airMataKanan.visible = am;
      if (am) {
        const panjang = .35 + p.airMata * 1.25;
        this.airMataKiri.scale.y = this.airMataKanan.scale.y = panjang;
        const jatuh = Math.sin(t * 6) * .012;
        this.airMataKiri.position.y = this.airMataKanan.position.y = -.02 - panjang * .09 + jatuh;
      }
      const ronaSkala = .25 + p.rona * 1.05;
      this.pipiKiri.visible = this.pipiKanan.visible = p.rona > 0.04;
      this.pipiKiri.scale.set(ronaSkala, .7 + p.rona * .7, 1);
      this.pipiKanan.scale.set(ronaSkala, .7 + p.rona * .7, 1);
      this.hidungKerut.forEach(h => h.visible = p.hidung > 0.25);
      this.keringatMesh.visible = p.keringat > 0.15;
      if (this.keringatMesh.visible)
        this.keringatMesh.position.y = .2 - ((t * .16) % .22);
      this.uratMesh.visible = p.urat > 0.15;
      if (this.uratMesh.visible) this.uratMesh.scale.setScalar(.5 + p.urat * .8);
      this.kantungMesh.forEach(k2 => k2.visible = p.kantung > 0.2);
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
