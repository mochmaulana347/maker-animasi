// Lokasi indoor "Rumah Kecil" untuk adegan film/animasi di dalam rumah.
// Ruangan set terbuka (dinding depan tidak ada) supaya kamera leluasa:
// lantai kayu, dinding hangat, dua jendela bercahaya + tirai, sofa + karpet,
// rak buku, lampu menyala, dapur kecil, meja makan, kasur di sudut, lukisan.
// Model memakai paket CC0 yang sudah ada (Furniture/Restaurant Bits KayKit);
// sisanya primitif three.js. Butuh global THREE + THREE.GLTFLoader.
//
// Pakai:
//   import { bangunRuangan, TITIK_KAMERA } from './indoor.js';
//   const ruang = bangunRuangan(scene, { basePath: 'models/packs/' });
//   ruang.setWaktu('malam'); ruang.update(dt);
//   camera.position.copy(TITIK_KAMERA.sofa.posisi);
//   camera.lookAt(TITIK_KAMERA.sofa.target);
const THREE = globalThis.THREE;

export const TITIK_KAMERA = {
  lebar:   { label: '🎬 Lebar',        posisi: null, target: null },
  sofa:    { label: '🛋️ Dekat sofa',   posisi: null, target: null },
  jendela: { label: '🪟 Dekat jendela', posisi: null, target: null },
  dapur:   { label: '🍳 Dapur',        posisi: null, target: null },
  kasur:   { label: '🛏️ Sudut kasur',  posisi: null, target: null },
};
function isiTitikKamera() {
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  TITIK_KAMERA.lebar.posisi = v(0, 3.1, 10.2);   TITIK_KAMERA.lebar.target = v(0, 1.2, -1.4);
  TITIK_KAMERA.sofa.posisi = v(.2, 2.0, 4.6);    TITIK_KAMERA.sofa.target = v(-1.7, 1.0, -1.7);
  TITIK_KAMERA.jendela.posisi = v(1.4, 2.3, 2.8); TITIK_KAMERA.jendela.target = v(-3.7, 1.9, -4.4);
  TITIK_KAMERA.dapur.posisi = v(.6, 2.5, 4.4);   TITIK_KAMERA.dapur.target = v(4.4, 1.15, -3.4);
  TITIK_KAMERA.kasur.posisi = v(-1.0, 2.3, 3.6); TITIK_KAMERA.kasur.target = v(-4.9, .8, -2.9);
}

const WARNA = {
  dinding: 0xf2e3c8, dindingBawah: 0xd9b98c, kayu: 0x9a6a42, kayuGelap: 0x6f4a2e,
  aksen: 0xc96f4a, aksen2: 0x4f7d74, kain: 0xb5523c, putih: 0xf7f1e3,
};

function mat(warna, opsi = {}) {
  return new THREE.MeshStandardMaterial({ color: warna, roughness: .85, metalness: 0, ...opsi });
}
function kotak(grup, w, h, d, x, y, z, warna, opsi = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), opsi.material || mat(warna, opsi.matOpsi));
  m.position.set(x, y, z);
  if (opsi.rotY) m.rotation.y = opsi.rotY;
  if (opsi.rotZ) m.rotation.z = opsi.rotZ;
  m.castShadow = opsi.bayang !== false; m.receiveShadow = true;
  grup.add(m); return m;
}
function silinder(grup, rAtas, rBawah, h, x, y, z, warna, opsi = {}) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rAtas, rBawah, h, opsi.segmen || 18),
    opsi.material || mat(warna, opsi.matOpsi));
  m.position.set(x, y, z);
  m.castShadow = opsi.bayang !== false; m.receiveShadow = true;
  grup.add(m); return m;
}

// Lukisan dinding prosedural: lanskap sederhana di kanvas.
function teksturLukisan(jenis) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 192;
  const g = c.getContext('2d');
  const langit = g.createLinearGradient(0, 0, 0, 192);
  if (jenis === 'senja') { langit.addColorStop(0, '#f7b267'); langit.addColorStop(1, '#c96f4a'); }
  else { langit.addColorStop(0, '#a8d8ea'); langit.addColorStop(1, '#e8f4f8'); }
  g.fillStyle = langit; g.fillRect(0, 0, 256, 192);
  g.fillStyle = jenis === 'senja' ? '#fff3b0' : '#ffdf6b';
  g.beginPath(); g.arc(jenis === 'senja' ? 128 : 205, jenis === 'senja' ? 105 : 42, 26, 0, 7); g.fill();
  g.fillStyle = jenis === 'senja' ? '#7a4a3a' : '#5a8a5a';
  g.beginPath(); g.moveTo(0, 192); g.lineTo(70, 95); g.lineTo(140, 192); g.fill();
  g.fillStyle = jenis === 'senja' ? '#5d382c' : '#3f6d4e';
  g.beginPath(); g.moveTo(90, 192); g.lineTo(185, 80); g.lineTo(256, 192); g.fill();
  g.fillStyle = 'rgba(255,255,255,.85)';
  for (const [x, y] of [[45, 38], [120, 26], [180, 55]]) {
    g.beginPath(); g.ellipse(x, y, 26, 10, 0, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  return t;
}

export function bangunRuangan(scene, opsi = {}) {
  isiTitikKamera();
  const basePath = opsi.basePath || 'models/packs/';
  const grup = new THREE.Group();
  grup.name = 'indoor-rumah-kecil';
  scene.add(grup);

  const L = 12, D = 9, T = 4.3; // lebar, dalam, tinggi ruangan

  // ---- Lantai kayu: papan-papan memanjang dengan rona bergantian ----
  const ronaKayu = [0x9a683f, 0x8d5f39, 0xa27147, 0x865a35];
  for (let i = 0; i < 15; i++) {
    const z = -D / 2 + .3 + i * .6;
    kotak(grup, L, .12, .58, 0, -.06, z, ronaKayu[i % 4], { bayang: false });
    // sambungan papan acak supaya tidak monoton
    kotak(grup, .05, .125, .58, -L / 2 + 1.5 + ((i * 2.7) % 9), -.058, z, 0x7c5636, { bayang: false });
  }
  kotak(grup, L + .6, .18, D + .6, 0, -.2, 0, 0x8a8f7a, { bayang: false }); // alas tanah

  // ---- Dinding belakang + samping (depan terbuka untuk kamera) ----
  kotak(grup, L, T, .24, 0, T / 2, -D / 2 - .12, WARNA.dinding, { bayang: false });
  kotak(grup, .24, T, D, -L / 2 - .12, T / 2, 0, 0xe9d6b8, { bayang: false });
  kotak(grup, .24, T, D, L / 2 + .12, T / 2, 0, 0xe9d6b8, { bayang: false });
  // Panel bawah + lis lantai + lis atas
  kotak(grup, L, 1.05, .06, 0, .52, -D / 2 + .03, WARNA.dindingBawah, { bayang: false });
  kotak(grup, .06, 1.05, D, -L / 2 + .03, .52, 0, WARNA.dindingBawah, { bayang: false });
  kotak(grup, .06, 1.05, D, L / 2 - .03, .52, 0, WARNA.dindingBawah, { bayang: false });
  kotak(grup, L, .16, .1, 0, .08, -D / 2 + .05, WARNA.kayuGelap, { bayang: false });
  kotak(grup, L, .18, .3, 0, T - .09, -D / 2 - .1, WARNA.kayu, { bayang: false });
  // Balok langit-langit (tanpa plafon penuh, cahaya kamera tetap masuk)
  for (const x of [-4, 0, 4]) kotak(grup, .28, .3, D - 1.4, x, T - .15, -.7, WARNA.kayuGelap);

  // ---- Jendela bercahaya + bingkai + tirai ----
  const kacaMat = new THREE.MeshBasicMaterial({ color: 0xcfeaf5 });
  const tiraiMat = mat(WARNA.kain, { roughness: 1 });
  function jendela(x, lebar = 2.0, tinggi = 2.2, y = 2.45) {
    const z = -D / 2 + .02;
    const kaca = new THREE.Mesh(new THREE.PlaneGeometry(lebar, tinggi), kacaMat);
    kaca.position.set(x, y, z); grup.add(kaca);
    const bingkai = WARNA.putih;
    kotak(grup, lebar + .18, .12, .1, x, y + tinggi / 2 + .06, z + .03, bingkai);
    kotak(grup, lebar + .3, .12, .22, x, y - tinggi / 2 - .06, z + .06, bingkai); // ambang
    kotak(grup, .12, tinggi, .1, x - lebar / 2 - .06, y, z + .03, bingkai);
    kotak(grup, .12, tinggi, .1, x + lebar / 2 + .06, y, z + .03, bingkai);
    kotak(grup, .07, tinggi, .06, x, y, z + .04, bingkai);
    kotak(grup, lebar, .07, .06, x, y, z + .04, bingkai);
    // Tirai bergelombang: silinder pipih berderet di dua sisi + batang
    silinder(grup, .035, .035, lebar + .7, x, y + tinggi / 2 + .28, z + .22, WARNA.kayuGelap)
      .rotation.z = Math.PI / 2;
    for (const sisi of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const t = silinder(grup, .09, .11, tinggi + .35,
          x + sisi * (lebar / 2 + .12) + (i - 1.5) * .1, y + .05, z + .2, 0,
          { material: tiraiMat, segmen: 10 });
        t.scale.z = .55;
      }
      kotak(grup, .34, .09, .16, x + sisi * (lebar / 2 + .12), y - .25, z + .22, 0xe0a458); // pengikat
    }
    // Tanaman kecil di ambang jendela
    silinder(grup, .11, .085, .18, x - lebar / 2 + .3, y - tinggi / 2 + .09, z + .12, WARNA.aksen);
    const daun = new THREE.Mesh(new THREE.SphereGeometry(.17, 10, 8), mat(0x4e7d46));
    daun.position.set(x - lebar / 2 + .3, y - tinggi / 2 + .34, z + .12);
    daun.castShadow = true; grup.add(daun);
  }
  jendela(-3.7);
  jendela(2.1, 1.7, 2.0, 2.5);

  // ---- Lukisan dinding ----
  function lukisan(x, y, w, h, jenis) {
    kotak(grup, w + .14, h + .14, .07, x, y, -D / 2 + .05, WARNA.kayuGelap);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: teksturLukisan(jenis) }));
    p.position.set(x, y, -D / 2 + .1); grup.add(p);
  }
  lukisan(-.55, 2.75, 1.35, 1.0, 'senja');
  lukisan(4.35, 2.95, .95, .72, 'siang');
  // Lukisan di dinding samping (menghadap ke dalam ruangan)
  for (const [sisi, z, jenis] of [[-1, .8, 'siang'], [1, .4, 'senja']]) {
    const bingkaiS = kotak(grup, .07, 1.05, 1.4, sisi * (L / 2 - .05), 2.7, z, WARNA.kayuGelap);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.25, .9),
      new THREE.MeshBasicMaterial({ map: teksturLukisan(jenis) }));
    p.position.set(sisi * (L / 2 - .1), 2.7, z);
    p.rotation.y = sisi < 0 ? Math.PI / 2 : -Math.PI / 2;
    grup.add(p);
    kotak(grup, .34, .07, 1.5, sisi * (L / 2 - .2), 1.95, z, WARNA.kayu); // rak dinding
  }
  // Jam dinding sederhana
  const jam = silinder(grup, .34, .34, .07, -.55, 3.75, -D / 2 + .08, WARNA.putih);
  jam.rotation.x = Math.PI / 2;
  kotak(grup, .045, .24, .03, -.55, 3.83, -D / 2 + .13, 0x333333, { bayang: false });
  kotak(grup, .2, .045, .03, -.47, 3.75, -D / 2 + .13, 0x333333, { bayang: false });

  // ---- Pencahayaan ruangan ----
  const cahayaUmum = new THREE.HemisphereLight(0xfff4e0, 0x8a6a4a, .75);
  grup.add(cahayaUmum);
  const matahari = new THREE.DirectionalLight(0xffe9c4, 1.05);
  matahari.position.set(-4, 7, 6);
  matahari.castShadow = true;
  matahari.shadow.mapSize.set(2048, 2048);
  matahari.shadow.camera.left = -9; matahari.shadow.camera.right = 9;
  matahari.shadow.camera.top = 9; matahari.shadow.camera.bottom = -9;
  grup.add(matahari);
  // Lampu gantung tengah ruangan
  silinder(grup, .025, .025, 1.0, -.6, T - .65, .2, 0x333333);
  const kap = silinder(grup, .16, .42, .42, -.6, T - 1.32, .2, WARNA.aksen2, { segmen: 20 });
  kap.material.side = THREE.DoubleSide;
  const bohlamMat = new THREE.MeshBasicMaterial({ color: 0xffe2a8 });
  const bohlam = new THREE.Mesh(new THREE.SphereGeometry(.11, 12, 10), bohlamMat);
  bohlam.position.set(-.6, T - 1.52, .2); grup.add(bohlam);
  const lampuGantung = new THREE.PointLight(0xffc98a, .85, 13, 1.6);
  lampuGantung.position.copy(bohlam.position); grup.add(lampuGantung);
  const lampuSofa = new THREE.PointLight(0xffb877, .55, 8, 1.8);
  lampuSofa.position.set(-3.45, 2.35, -2.6); grup.add(lampuSofa);
  const lampuDapur = new THREE.PointLight(0xffd9a0, .5, 8, 1.8);
  lampuDapur.position.set(4.3, 2.6, -2.6); grup.add(lampuDapur);

  // Debu halus melayang di cahaya (hidup untuk adegan dekat)
  const nDebu = 90, posDebu = new Float32Array(nDebu * 3), faseDebu = [];
  for (let i = 0; i < nDebu; i++) {
    posDebu[i * 3] = -5 + Math.random() * 10;
    posDebu[i * 3 + 1] = .4 + Math.random() * 3.2;
    posDebu[i * 3 + 2] = -4 + Math.random() * 7.5;
    faseDebu.push(Math.random() * 6.28);
  }
  const geoDebu = new THREE.BufferGeometry();
  geoDebu.setAttribute('position', new THREE.BufferAttribute(posDebu, 3));
  const debu = new THREE.Points(geoDebu, new THREE.PointsMaterial({
    color: 0xffe9c4, size: .035, transparent: true, opacity: .55, depthWrite: false }));
  debu.frustumCulled = false; grup.add(debu);

  // ---- Model CC0 (Furniture + Restaurant Bits) ----
  const loader = new THREE.GLTFLoader();
  const cache = new Map();
  let dimuat = 0, total = 0;
  const status = () => { if (opsi.onStatus) opsi.onStatus(dimuat, total); };
  function taruh(pack, berkas, x, z, o = {}) {
    total++; status();
    const url = basePath + pack + '/' + berkas + '.glb';
    if (!cache.has(url)) cache.set(url, new Promise((res, rej) =>
      loader.load(url, g => res(g.scene), undefined, rej)));
    return cache.get(url).then(tpl => {
      const obj = tpl.clone(true);
      const kotakB = new THREE.Box3().setFromObject(obj);
      const ukuran = kotakB.getSize(new THREE.Vector3());
      const tengah = kotakB.getCenter(new THREE.Vector3());
      const skala = o.w ? o.w / Math.max(ukuran.x, ukuran.z, .001)
        : (o.h || 1.2) / Math.max(ukuran.y, .001);
      obj.scale.setScalar(skala);
      obj.position.set(-tengah.x * skala, -kotakB.min.y * skala, -tengah.z * skala);
      obj.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      const g = new THREE.Group();
      g.position.set(x, o.y || 0, z); g.rotation.y = o.rot || 0;
      g.add(obj); grup.add(g);
      dimuat++; status();
    }).catch(e => { console.warn('Model indoor gagal', url, e); dimuat++; status(); });
  }

  const janji = [
    // Ruang santai: sofa menghadap kamera, karpet, meja rendah, kursi santai
    taruh('furniture', 'rug_oval_A', -1.65, .15, { w: 4.4 }),
    taruh('furniture', 'couch_pillows', -1.65, -1.85, { h: 1.5 }),
    taruh('furniture', 'armchair', .45, .3, { h: 1.45, rot: -.85 }),
    taruh('furniture', 'table_low', -1.65, .15, { h: .72 }),
    taruh('furniture', 'book_set', -1.95, .05, { h: .3, y: .74 }),
    taruh('restaurant', 'plate', -1.3, .38, { w: .48, y: .74 }),
    taruh('furniture', 'lamp_standing', -3.45, -2.6, { h: 2.6 }),
    taruh('furniture', 'shelf_B_large_decorated', 5.5, 1.15, { w: 1.7, rot: -Math.PI / 2 }),
    taruh('furniture', 'cabinet_medium_decorated', .35, -4.05, { w: 1.55 }),
    taruh('furniture', 'cactus_medium_A', -5.35, 2.85, { h: 1.25 }),
    // Sudut kasur di bawah jendela kiri + meja samping + lampu meja
    taruh('furniture', 'bed_single_A', -4.95, -2.75, { h: 1.25, rot: Math.PI / 2 }),
    taruh('furniture', 'table_medium', -3.7, -4.05, { h: 1.0 }),
    taruh('furniture', 'lamp_table', -3.7, -4.05, { h: .72, y: 1.02 }),
    taruh('furniture', 'chair_A_wood', -5.3, -.65, { h: 1.25, rot: 2.4 }),
    // Dapur kecil kanan belakang + meja makan
    taruh('restaurant', 'kitchencounter_straight_A_decorated', 4.15, -4.0, { w: 2.3, rot: Math.PI }),
    taruh('restaurant', 'kitchencounter_straight_B', 2.55, -4.05, { w: 1.7, rot: Math.PI }),
    taruh('restaurant', 'fridge_A_decorated', 5.45, -3.95, { w: 1.3, rot: Math.PI }),
    taruh('restaurant', 'oven', 5.5, -2.35, { w: 1.0, rot: -Math.PI / 2 }),
    taruh('restaurant', 'pot_A_stew', 4.15, -4.0, { h: .45, y: .98 }),
    taruh('restaurant', 'jar_A_large', 2.7, -4.05, { h: .5, y: 1.02 }),
    taruh('restaurant', 'crate_tomatoes', 5.35, -.95, { h: .9, rot: -.3 }),
    taruh('restaurant', 'table_round_A', 3.9, -.55, { h: .88 }),
    taruh('restaurant', 'chair_A', 2.85, -.55, { h: 1.25, rot: Math.PI / 2 }),
    taruh('restaurant', 'chair_B', 4.95, -.55, { h: 1.25, rot: -Math.PI / 2 }),
    taruh('restaurant', 'food_burger', 3.9, -.55, { h: .3, y: .92 }),
    taruh('restaurant', 'menu', 2.15, -1.95, { h: 1.1, rot: .35 }),
  ];


  let waktuMode = 'siang';
  function setWaktu(mode) {
    waktuMode = mode;
    if (mode === 'malam') {
      kacaMat.color.set(0x24344d);
      cahayaUmum.intensity = .13; cahayaUmum.color.set(0x8fa3c7);
      matahari.intensity = .05; matahari.color.set(0x9db8e8);
      lampuGantung.intensity = 1.5; lampuSofa.intensity = 1.05; lampuDapur.intensity = .95;
      bohlamMat.color.set(0xffd9a0);
      debu.material.opacity = .3;
    } else if (mode === 'sore') {
      kacaMat.color.set(0xf7c98b);
      cahayaUmum.intensity = .55; cahayaUmum.color.set(0xffd9b0);
      matahari.intensity = .8; matahari.color.set(0xffb877);
      lampuGantung.intensity = 1.05; lampuSofa.intensity = .8; lampuDapur.intensity = .7;
      bohlamMat.color.set(0xffe2a8);
      debu.material.opacity = .6;
    } else {
      kacaMat.color.set(0xcfeaf5);
      cahayaUmum.intensity = .75; cahayaUmum.color.set(0xfff4e0);
      matahari.intensity = 1.05; matahari.color.set(0xffe9c4);
      lampuGantung.intensity = .85; lampuSofa.intensity = .55; lampuDapur.intensity = .5;
      bohlamMat.color.set(0xffe2a8);
      debu.material.opacity = .55;
    }
  }
  setWaktu(opsi.waktu || 'siang');

  let t = 0;
  function update(dt) {
    t += dt;
    // Lampu berdenyut sangat halus, debu melayang pelan.
    const dasar = waktuMode === 'malam' ? 1.5 : waktuMode === 'sore' ? 1.05 : .85;
    lampuGantung.intensity = dasar + Math.sin(t * 7.3) * .025;
    const p = geoDebu.attributes.position.array;
    for (let i = 0; i < nDebu; i++) {
      p[i * 3] += Math.sin(t * .35 + faseDebu[i]) * dt * .05;
      p[i * 3 + 1] += Math.cos(t * .28 + faseDebu[i] * 1.7) * dt * .035;
    }
    geoDebu.attributes.position.needsUpdate = true;
  }

  function dispose() {
    scene.remove(grup);
    grup.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
    });
  }

  return {
    grup, kameraTitik: TITIK_KAMERA, setWaktu, update, dispose,
    siap: Promise.all(janji),
    get dimuat() { return dimuat; }, get total() { return total; },
  };
}

export default bangunRuangan;
