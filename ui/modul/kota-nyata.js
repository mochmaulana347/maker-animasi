/*
 * Tema "Kota Nyata" — jalan kota semi-realistis/stylized dewasa dari
 * paket aset CC0 yang sudah ada di repo (KayKit City Builder Bits,
 * Kenney Nature Kit). Paket world baru (Kenney City Kit/Quaternius)
 * tidak terjangkau dari VM saat dibuat, jadi tema ini memakai packs
 * lokal dengan material/warna natural + detail jalanan.
 * Berdampingan dengan Kota Luas kartun; tidak menghapusnya.
 */
(function (global) {
  'use strict';
  const THREE = global.THREE;

  function teksturNoise(warnaDasar, bintik, skala) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = warnaDasar; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = bintik[Math.floor(Math.random() * bintik.length)];
      g.globalAlpha = .12 + Math.random() * .25;
      g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    g.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(skala, skala);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }
  const MAT = (warna, rough, tex) => new THREE.MeshStandardMaterial({
    color: warna, roughness: rough == null ? .95 : rough, metalness: 0, map: tex || null,
  });

  function buildKotaNyata(scene, opsi) {
    opsi = opsi || {};
    const root = new THREE.Group(); root.name = 'kota-nyata'; root.visible = false;
    scene.add(root);
    const base = opsi.basePath || 'models/packs/';

    // cahaya natural (terpisah dari kota kartun, dinyalakan saat tema aktif)
    const hemi = new THREE.HemisphereLight(0xcfe4f5, 0x5a5a4e, .5); root.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff2dd, 1.15);
    sun.position.set(45, 70, 25); sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    sun.shadow.camera.left = -70; sun.shadow.camera.right = 70;
    sun.shadow.camera.top = 70; sun.shadow.camera.bottom = -70;
    sun.shadow.camera.far = 220; sun.shadow.bias = -0.0004; sun.shadow.normalBias = .03;
    root.add(sun); root.add(sun.target);
    const lampuMalam = [];

    // tanah & jalan aspal bermarka
    const texAspal = teksturNoise('#3c3f42', ['#2e3033', '#4a4d50', '#55585c'], 30);
    const texBeton = teksturNoise('#9a9a94', ['#87877f', '#adada6', '#7c7c74'], 24);
    const texRumput = teksturNoise('#5d7a43', ['#4d6836', '#6d8a50', '#55703c'], 40);
    const tanah = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), MAT(0xffffff, 1, texRumput));
    tanah.rotation.x = -Math.PI / 2; tanah.position.y = -.02; tanah.receiveShadow = true; root.add(tanah);

    const jalan = new THREE.Group(); root.add(jalan);
    const aspal = new THREE.Mesh(new THREE.PlaneGeometry(14, 190), MAT(0xffffff, .98, texAspal));
    aspal.rotation.x = -Math.PI / 2; aspal.receiveShadow = true; jalan.add(aspal);
    const aspal2 = new THREE.Mesh(new THREE.PlaneGeometry(190, 14), MAT(0xffffff, .98, texAspal));
    aspal2.rotation.x = -Math.PI / 2; aspal2.position.y = .005; aspal2.receiveShadow = true; jalan.add(aspal2);
    // trotoar
    [[-8.6, 0, 3.2, 190], [8.6, 0, 3.2, 190], [0, -8.6, 190, 3.2], [0, 8.6, 190, 3.2]].forEach(([x, z, w, d]) => {
      const t = new THREE.Mesh(new THREE.BoxGeometry(w, .18, d), MAT(0xffffff, .95, texBeton));
      t.position.set(x, .09, z); t.receiveShadow = true; t.castShadow = false; jalan.add(t);
    });
    // marka tengah putus-putus + garis tepi
    const matMarka = MAT(0xf2f0e6, .8), matKuning = MAT(0xd9a821, .8);
    for (let z = -92; z < 95; z += 6) {
      if (Math.abs(z) < 10) continue;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(.32, 3), matKuning);
      m.rotation.x = -Math.PI / 2; m.position.set(0, .02, z); jalan.add(m);
      const m2 = m.clone(); m2.rotation.z = Math.PI / 2; m2.position.set(z, .025, 0); jalan.add(m2);
    }
    [-6.6, 6.6].forEach(x => {
      const g1 = new THREE.Mesh(new THREE.PlaneGeometry(.22, 190), matMarka);
      g1.rotation.x = -Math.PI / 2; g1.position.set(x, .02, 0); jalan.add(g1);
      const g2 = new THREE.Mesh(new THREE.PlaneGeometry(190, .22), matMarka);
      g2.rotation.x = -Math.PI / 2; g2.position.set(0, .02, x); jalan.add(g2);
    });
    // zebra cross
    for (let i = -2; i <= 2; i++) {
      const z1 = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 4.6), matMarka);
      z1.rotation.x = -Math.PI / 2; z1.position.set(i * 2.4, .03, 10.5); jalan.add(z1);
      const z2 = z1.clone(); z2.position.z = -10.5; jalan.add(z2);
    }

    // model packs CC0
    const loader = new THREE.GLTFLoader();
    const cache = new Map();
    let dimuat = 0, total = 0;
    function taruh(pack, berkas, x, z, o) {
      o = o || {}; total++;
      const url = base + pack + '/' + berkas + '.glb';
      if (!cache.has(url)) cache.set(url, new Promise((res, rej) => loader.load(url, g => res(g.scene), undefined, rej)));
      cache.get(url).then(tpl => {
        const obj = tpl.clone(true);
        const kotak = new THREE.Box3().setFromObject(obj);
        const ukuran = kotak.getSize(new THREE.Vector3());
        const tengah = kotak.getCenter(new THREE.Vector3());
        const skala = (o.h || 3) / Math.max(ukuran.y, .001);
        obj.scale.setScalar(skala);
        obj.position.set(-tengah.x * skala, -kotak.min.y * skala, -tengah.z * skala);
        obj.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
        const grup = new THREE.Group();
        grup.position.set(x, o.y || 0, z); grup.rotation.y = o.rot || 0;
        grup.add(obj); root.add(grup);
        dimuat++;
      }).catch(e => console.warn('KotaNyata model gagal', berkas, e));
    }

    // deretan gedung komersial KayKit di empat sisi persimpangan
    const gedung = ['building_A_withoutBase', 'building_B_withoutBase', 'building_C_withoutBase',
      'building_D_withoutBase', 'building_E_withoutBase', 'building_F_withoutBase',
      'building_G_withoutBase', 'building_H_withoutBase'];
    let gi = 0;
    for (let s = -1; s <= 1; s += 2) {
      for (let i = 0; i < 5; i++) {
        const z = -62 + i * 26 + (s > 0 ? 6 : 0);
        if (Math.abs(z) < 16) continue;
        taruh('city', gedung[gi++ % gedung.length], s * 23, z, { h: 13 + (gi % 4) * 3.5, rot: s > 0 ? -Math.PI / 2 : Math.PI / 2 });
        const x = -62 + i * 26 + (s > 0 ? 0 : 6);
        if (Math.abs(x) >= 16)
          taruh('city', gedung[gi++ % gedung.length], x, s * 23, { h: 12 + (gi % 3) * 4, rot: s > 0 ? Math.PI : 0 });
      }
    }
    taruh('city', 'watertower', -34, -34, { h: 17 });
    // kendaraan parkir + melintas diam
    [['car_taxi', 4.6, -26, 0], ['car_sedan', -4.6, 30, Math.PI], ['car_hatchback', 4.6, 44, 0],
     ['car_sedan', -30, 4.6, Math.PI / 2], ['car_taxi', 36, -4.6, -Math.PI / 2],
     ['car_hatchback', -4.6, -48, Math.PI]].forEach(([b, x, z, r]) =>
      taruh('city', b, x, z, { h: 1.55, rot: r, y: .02 }));
    // lampu jalan, hydrant, bangku, kotak, lampu lalu lintas
    for (let z = -66; z <= 66; z += 22) {
      if (Math.abs(z) < 12) continue;
      taruh('city', 'streetlight', -7.6, z, { h: 5.2, rot: Math.PI / 2 });
      taruh('city', 'streetlight', 7.6, z + 11, { h: 5.2, rot: -Math.PI / 2 });
      taruh('city', 'streetlight', z, -7.6, { h: 5.2, rot: 0 });
      taruh('city', 'streetlight', z + 11, 7.6, { h: 5.2, rot: Math.PI });
      const pl = new THREE.PointLight(0xffc98a, 0, 26, 1.6);
      pl.position.set(-7.6, 5, z); root.add(pl); lampuMalam.push(pl);
      const pl2 = new THREE.PointLight(0xffc98a, 0, 26, 1.6);
      pl2.position.set(7.6, 5, z + 11); root.add(pl2); lampuMalam.push(pl2);
    }
    [[-8.4, 12.5, 0], [8.4, -12.5, Math.PI], [12.5, 8.4, -Math.PI / 2], [-12.5, -8.4, Math.PI / 2]]
      .forEach(([x, z, r]) => taruh('city', 'trafficlight_A', x, z, { h: 4.6, rot: r }));
    [[-8.8, 20], [8.8, -34], [-24, 8.8], [40, -8.8]].forEach(([x, z]) => taruh('city', 'firehydrant', x, z, { h: .95 }));
    [[-8.8, -20, Math.PI / 2], [8.8, 26, -Math.PI / 2], [22, 8.8, 0]].forEach(([x, z, r]) => taruh('city', 'bench', x, z, { h: 1, rot: r }));
    [[-9, 38], [9, -44], [48, 9]].forEach(([x, z]) => taruh('city', 'box_A', x, z, { h: 1.1 }));
    // pohon & semak natural di trotoar dan petak hijau
    const pohon = ['tree_default', 'tree_oak', 'tree_pineTallA', 'tree_pineRoundA'];
    let pi = 0;
    for (let z = -70; z <= 70; z += 14) {
      if (Math.abs(z) < 13) continue;
      taruh('nature', pohon[pi++ % pohon.length], -10.6, z + 4, { h: 5.5 + (pi % 3) });
      taruh('nature', pohon[pi++ % pohon.length], 10.6, z - 3, { h: 5 + (pi % 4) });
      taruh('nature', pohon[pi++ % pohon.length], z + 4, -10.6, { h: 5.5 + (pi % 3) });
      taruh('nature', pohon[pi++ % pohon.length], z - 3, 10.6, { h: 5 + (pi % 4) });
    }
    for (let i = 0; i < 26; i++) {
      const x = (Math.random() - .5) * 150, z = (Math.random() - .5) * 150;
      if (Math.abs(x) < 13 || Math.abs(z) < 13) continue;
      taruh('nature', i % 3 ? 'plant_bush' : 'grass_large', x, z, { h: .8 + Math.random() * .5 });
    }

    const langit = { siang: 0xa8c8e0, sore: 0xe8b48a, malam: 0x1a2436 };
    function setTimeOfDay(mode) {
      scene.background = new THREE.Color(langit[mode] || langit.siang);
      scene.fog = new THREE.Fog(langit[mode] || langit.siang, 130, 320);
      if (mode === 'sore') {
        sun.color.set(0xffb36b); sun.intensity = 1.0; sun.position.set(-70, 26, 30);
        hemi.color.set(0xf5cf9e); hemi.groundColor.set(0x5a4a3a); hemi.intensity = .42;
      } else if (mode === 'malam') {
        sun.color.set(0x8fb4e8); sun.intensity = .22; sun.position.set(30, 70, -40);
        hemi.color.set(0x33507a); hemi.groundColor.set(0x22261e); hemi.intensity = .3;
      } else {
        sun.color.set(0xfff2dd); sun.intensity = 1.15; sun.position.set(45, 70, 25);
        hemi.color.set(0xcfe4f5); hemi.groundColor.set(0x5a5a4e); hemi.intensity = .5;
      }
      lampuMalam.forEach(l => l.intensity = mode === 'malam' ? .9 : mode === 'sore' ? .35 : 0);
    }
    setTimeOfDay('siang');

    return {
      group: root, setTimeOfDay,
      get dimuat() { return dimuat; }, get total() { return total; },
      update() {},
    };
  }

  global.KotaNyata = { buildKotaNyata };
})(typeof window !== 'undefined' ? window : globalThis);
