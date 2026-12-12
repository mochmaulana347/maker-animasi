/* ============================================================
   KotaLuas — map kota blocky LUAS multi-guna untuk scene animasi.
   Satu kota, banyak zona latar cerita. Memakai paket aset
   TownAssets (assets.js) + bangunan zona buatan sendiri.
   Three.js r128, tanpa build step.

   Cara pakai:
     <script src="../public/three.min.js"></script>
     <script src="assets.js"></script>
     <script src="kota-luas.js"></script>
     const kota = KotaLuas.buildKotaLuas(scene);
     // kota.zones  -> daftar zona {id,name,desc,center,camera:{pos,target}}
     // kota.setTimeOfDay('siang'|'sore'|'malam')
     // tiap frame: kota.update(dt, now);
     // karakter contoh: kota.characters (animasi pakai TownAssets.animateCharacter)

   Zona: alun-alun+gerbang+menara jam, jalan toko, pasar, perumahan,
   sekolah, taman+kolam, sungai+jembatan, bukit, sawah, stasiun,
   pantai. Skala sama dengan karakter blocky TownAssets.
   ============================================================ */
(function (global) {
'use strict';
const THREE = global.THREE;
if (!THREE) throw new Error('KotaLuas butuh THREE (three.min.js r128) dimuat lebih dulu');
if (!global.TownAssets) throw new Error('KotaLuas butuh TownAssets (assets.js) dimuat lebih dulu');
const TA = global.TownAssets;

/* ---------- RNG deterministik (map sama tiap dimuat) ---------- */
let seed = 20261210;
const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rr = (a, b) => a + rnd() * (b - a);
const pick = a => a[Math.floor(rnd() * a.length)];

/* ---------- helper bersama (material & geometry di-cache) ---------- */
const matCache = new Map();
const SM = c => { if (!matCache.has(c)) matCache.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: .9, metalness: 0 })); return matCache.get(c); };
const geoCache = new Map();
const BG = (w, h, d) => { const k = w + 'x' + h + 'x' + d; if (!geoCache.has(k)) geoCache.set(k, new THREE.BoxGeometry(w, h, d)); return geoCache.get(k); };
function box(w, h, d, c, x, y, z, parent) {
  const m = new THREE.Mesh(BG(w, h, d), SM(c));
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
  if (parent) parent.add(m); return m;
}
function cyl(rt, rb, h, c, x, y, z, parent, seg) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 12), SM(c));
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
  if (parent) parent.add(m); return m;
}
function cone(r, h, c, x, y, z, parent, seg) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg || 10), SM(c));
  m.position.set(x, y, z); m.castShadow = true;
  if (parent) parent.add(m); return m;
}
function canvasTex(w, h, draw, rx, ry) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (rx) t.repeat.set(rx, ry || rx);
  return t;
}
function signMesh(txt, bg, fg, w, h) {
  const tex = canvasTex(256, 64, (g, cw, ch) => {
    g.fillStyle = bg; g.fillRect(0, 0, cw, ch);
    g.strokeStyle = fg; g.lineWidth = 5; g.strokeRect(4, 4, cw - 8, ch - 8);
    g.fillStyle = fg; g.font = 'bold 32px sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, cw / 2, ch / 2 + 2);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w || 3, h || .75),
    new THREE.MeshBasicMaterial({ map: tex }));
}
function stripeTex(c1, c2) {
  return canvasTex(128, 128, (g, w, h) => {
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? c1 : c2; g.fillRect(i * w / 8, 0, w / 8, h); }
  }, 2, 1);
}
/* item TownAssets (building/tree/lamp/dst) ditempatkan ke grup zona */
let itemSeq = 1;
function item(type, x, z, props, extra, parent) {
  const it = Object.assign({ id: 'kota-' + type + '-' + (itemSeq++), type, x, z, rotY: 0, scale: 1, props: props || {} }, extra || {});
  const obj = TA.buildItem(it);
  if (parent) parent.add(obj);
  return obj;
}
const tree = (x, z, s, parent) => item('tree', x, z, {}, { scale: s || rr(.9, 1.35), rotY: rr(0, 6.3) }, parent);
const lamp = (x, z, face, parent) => item('lamp', x, z, { face: face || 1 }, {}, parent);
const bench = (x, z, rotY, parent) => item('bench', x, z, {}, { rotY: rotY || 0 }, parent);
const pot = (x, z, parent) => item('flowerpot', x, z, {}, {}, parent);

/* ---------- daftar zona + kamera yang disarankan ---------- */
const ZONES = [
  { id: 'kota', name: 'Seluruh Kota', desc: 'Pandangan udara seluruh map', center: [0, 0], camera: { pos: [0, 118, 124], target: [0, 0, 2] } },
  { id: 'alun', name: 'Alun-alun & Gerbang', desc: 'Pusat kota: air mancur, gerbang QUEUE TOWN, menara jam', center: [0, 0], camera: { pos: [1.5, 7.5, 33], target: [0, 3, 11] }, streetCamera: { pos: [0, 1.7, 25], target: [0, 3.2, 10] } },
  { id: 'toko', name: 'Jalan Toko', desc: 'Deretan toko KOPI, ROTI, MIE, BUKU, BUNGA, TOKO', center: [0, 40], camera: { pos: [13, 9, 59], target: [0, 3, 36] }, streetCamera: { pos: [1.6, 1.7, 64], target: [0, 2.4, 30] } },
  { id: 'pasar', name: 'Pasar Tradisional', desc: 'Lapak-lapak bertenda warna-warni', center: [-38, 18], camera: { pos: [-23, 13, 35], target: [-38, 1.5, 16] }, streetCamera: { pos: [-38, 1.7, 32], target: [-38, 1.9, 8] } },
  { id: 'perumahan', name: 'Perumahan', desc: 'Rumah-rumah kecil berpagar dan halaman', center: [-42, -34], camera: { pos: [-25, 14, -15], target: [-43, 2, -35] }, streetCamera: { pos: [-38, 1.7, -13], target: [-41, 2.2, -42] } },
  { id: 'sekolah', name: 'Sekolah', desc: 'Gedung sekolah, lapangan, tiang bendera', center: [42, -36], camera: { pos: [25, 13, -17], target: [42, 2, -37] }, streetCamera: { pos: [42, 1.7, -17], target: [42, 3.4, -40] } },
  { id: 'taman', name: 'Taman & Kolam', desc: 'Pohon rindang, kolam, jembatan kecil, gazebo', center: [44, 16], camera: { pos: [29, 12, 33], target: [45, 1, 14] } },
  { id: 'sungai', name: 'Sungai & Jembatan', desc: 'Sungai mengalir ke laut, jembatan jalan utama', center: [69, 0], camera: { pos: [51, 12, 19], target: [69, 1, -2] } },
  { id: 'bukit', name: 'Bukit Pohon Besar', desc: 'Bukit di ujung kota dengan pohon raksasa', center: [-70, -62], camera: { pos: [-49, 17, -41], target: [-70, 7, -63] } },
  { id: 'sawah', name: 'Sawah', desc: 'Petak sawah berundak, gubuk, orang-orangan sawah', center: [-48, 54], camera: { pos: [-29, 15, 73], target: [-50, 1, 50] } },
  { id: 'stasiun', name: 'Stasiun', desc: 'Stasiun kecil, peron, kereta warna-warni', center: [8, -64], camera: { pos: [24, 11, -45], target: [6, 3, -64] }, streetCamera: { pos: [17, 1.7, -57], target: [-6, 2.6, -65] } },
  { id: 'pantai', name: 'Pantai', desc: 'Pasir, laut, payung pantai, pohon kelapa, perahu', center: [30, 84], camera: { pos: [11, 12, 65], target: [34, 1, 86] } }
];

/* ---------- pembangun zona ---------- */
function buildBase(scene, root, state) {
  scene.background = new THREE.Color(0x79c7e8);
  scene.fog = new THREE.Fog(0xa8d8e8, 170, 440);
  const hemi = new THREE.HemisphereLight(0xdff2ff, 0x6f7a4a, .55); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff6e0, 1.05);
  sun.position.set(60, 90, 40); sun.castShadow = true;
  // shadow map tajam: frustum sempit mengikuti fokus kamera/zona (setShadowFocus),
  // bukan menutupi seluruh 210x210 sekaligus. 4096 di desktop, 2048 di HP.
  const shadowRes = (global.innerWidth || 1280) < 820 ? 2048 : 4096;
  sun.shadow.mapSize.set(shadowRes, shadowRes);
  sun.shadow.bias = -0.00035; sun.shadow.normalBias = .55; sun.shadow.radius = 2;
  Object.assign(sun.shadow.camera, { left: -58, right: 58, top: 58, bottom: -58, near: 10, far: 320 });
  scene.add(sun); scene.add(sun.target);
  const skyTex = canvasTex(16, 256, (ctx, w, h) => {
    // langit kartun pita warna solid (flat, disengaja) — bukan gradasi halus
    ctx.fillStyle = '#2f8fc9'; ctx.fillRect(0, 0, w, h * .42);
    ctx.fillStyle = '#5db4e2'; ctx.fillRect(0, h * .42, w, h * .3);
    ctx.fillStyle = '#a5dcf0'; ctx.fillRect(0, h * .72, w, h * .16);
    ctx.fillStyle = '#e6f3da'; ctx.fillRect(0, h * .88, w, h * .12);
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(340, 24, 16),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }));
  root.add(sky);
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(9.5, 32),
    new THREE.MeshBasicMaterial({ color: 0xfff3b0, fog: false }));
  sunDisc.position.set(120, 130, -260); sunDisc.lookAt(0, 0, 0); root.add(sunDisc);
  // bintang (muncul malam)
  const starN = 500, starPos = new Float32Array(starN * 3);
  for (let i = 0; i < starN; i++) {
    const a = rr(0, Math.PI * 2), e = rr(.12, 1.4), r = 320;
    starPos.set([Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r], i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, fog: false, transparent: true, opacity: 0 }));
  root.add(stars);
  // tanah rumput luas
  const grassTex = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#4da337'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = ['rgba(18,64,12,.34)', 'rgba(150,220,95,.32)', 'rgba(30,105,28,.4)'][i % 3];
      ctx.fillRect(rnd() * w, rnd() * h, 2, 3.2);
    }
  }, 60, 60);
  const ground = new THREE.Mesh(new THREE.BoxGeometry(210, .2, 210),
    new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }));
  ground.position.y = -.1; ground.receiveShadow = true; ground.name = 'tanah'; root.add(ground);
  // gunung latar jauh
  [[-150, -190, 70, 55, 0x4e7f96], [-40, -215, 92, 70, 0x558a7d], [80, -205, 76, 58, 0x47738f], [185, -150, 64, 46, 0x5d8f7a], [-200, -60, 66, 50, 0x4e7f96], [205, 30, 58, 40, 0x558a7d]]
    .forEach(([x, z, r, h, c]) => { const m = cone(r, h, c, x, h / 2 - 2, z, root, 7); m.castShadow = false; m.receiveShadow = false; m.material = new THREE.MeshLambertMaterial({ color: c, fog: false }); (state.mountainMats = state.mountainMats || []).push([m.material, c]); cone(r * .26, h * .22, 0xf4f9ff, x, h - h * .11 - 2, z, root, 7).castShadow = false; });
  state.hemi = hemi; state.sun = sun; state.sky = sky; state.sunDisc = sunDisc; state.stars = stars;
}

const roadTexC = () => canvasTex(256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#454f63'; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 1500; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(0,0,0,.16)' : 'rgba(255,255,255,.10)';
    ctx.fillRect(rnd() * w, rnd() * h, 2, 3.2);
  }
}, 2, 40);
function road(x, z, w, d, parent) {
  const tex = roadTexC(); tex.repeat.set(Math.max(1, w / 3), Math.max(1, d / 3));
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, .06, d),
    new THREE.MeshStandardMaterial({ map: tex, roughness: .95 }));
  m.position.set(x, .03, z); m.receiveShadow = true; parent.add(m); return m;
}
function sidewalk(x, z, w, d, parent) { const m = box(w, .16, d, 0xe3d7bd, x, .08, z, parent); m.castShadow = false; return m; }
function buildRoads(root) {
  const g = new THREE.Group(); g.name = 'jalan'; root.add(g);
  road(0, 2, 6.5, 152, g);            // utama utara-selatan (stasiun -> pantai)
  road(-7, 0, 142, 6.5, g);           // utama barat-timur (sungai dipotong jembatan)
  road(-38, -5, 5.5, 82, g);          // jalan barat: perumahan-pasar-sawah
  road(42, -9, 5.5, 78, g);           // jalan timur: sekolah-taman
  road(-19, 58, 82, 5.5, g);          // jalan selatan: sawah-toko
  road(0, -36, 84, 5, g);             // penghubung perumahan-sekolah
  sidewalk(-4.1, 2, 1.6, 152, g); sidewalk(4.1, 2, 1.6, 152, g);
  sidewalk(-7, -4.1, 142, 1.6, g); sidewalk(-7, 4.1, 142, 1.6, g);
  // marka putus-putus (instanced)
  const dashPos = [];
  for (let z = -72; z < 76; z += 4) if (Math.abs(z) > 17) dashPos.push([0, z, 0]);
  for (let x = -76; x < 62; x += 4) if (Math.abs(x) > 17) dashPos.push([x, 0, 1]);
  for (let z = -44; z < 34; z += 4) dashPos.push([-38, z, 0]);
  for (let z = -46; z < 28; z += 4) dashPos.push([42, z, 0]);
  const dashes = new THREE.InstancedMesh(BG(.24, .03, 1.6), SM(0xf7f3e2), dashPos.length);
  const dummy = new THREE.Object3D();
  dashPos.forEach(([x, z, rot], i) => {
    dummy.position.set(x, .08, z); dummy.rotation.set(0, rot ? Math.PI / 2 : 0, 0);
    dummy.scale.set(1, 1, 1); dummy.updateMatrix(); dashes.setMatrixAt(i, dummy.matrix);
  });
  dashes.receiveShadow = true; g.add(dashes);
  // zebra cross di selatan alun-alun
  for (let x = -2.4; x <= 2.5; x += .95) box(.55, .03, 1.8, 0xf7f3e2, x, .08, 20.5, g).castShadow = false;
  // lampu jalan sepanjang jalan utama
  for (let z = -64; z <= 68; z += 16) { if (Math.abs(z) < 18) continue; lamp(-4.4, z, 1, g); lamp(4.4, z + 8, -1, g); }
  for (let x = -68; x <= 56; x += 16) { if (Math.abs(x) < 18) continue; lamp(x, -4.4, 1, g); lamp(x + 8, 4.4, -1, g); }
}

function buildAlun(root, state) {
  const g = new THREE.Group(); g.name = 'zona-alun-alun'; root.add(g);
  const paveTex = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#e0c491'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(125,90,45,.65)'; ctx.lineWidth = 3;
    for (let i = 0; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(i * 64, 0); ctx.lineTo(i * 64, h); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i * 64); ctx.lineTo(w, i * 64); ctx.stroke(); }
    for (let i = 0; i < 500; i++) { ctx.fillStyle = 'rgba(0,0,0,.08)'; ctx.fillRect(rnd() * w, rnd() * h, 2, 2); }
  }, 10, 10);
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, .18, 40),
    new THREE.MeshStandardMaterial({ map: paveTex, roughness: .95 }));
  plaza.position.y = .09; plaza.receiveShadow = true; g.add(plaza);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(16, .22, 8, 48), SM(0xb84a39));
  ring.rotation.x = Math.PI / 2; ring.position.y = .18; g.add(ring);
  // air mancur
  const f = new THREE.Group(); f.position.set(0, 0, -2); g.add(f);
  cyl(3.4, 3.7, .8, 0xe8dcc4, 0, .55, 0, f, 24);
  const fWater = cyl(3.05, 3.05, .18, 0x1f9bd1, 0, .92, 0, f, 24);
  fWater.material = new THREE.MeshStandardMaterial({ color: 0x1f9bd1, roughness: .15, metalness: .1, transparent: true, opacity: .88 });
  cyl(.42, .6, 1.9, 0xe8dcc4, 0, 1.7, 0, f, 12);
  cyl(1.25, .9, .35, 0xe8dcc4, 0, 2.7, 0, f, 18);
  const spray = cone(.85, 1.7, 0xbfe8f7, 0, 3.6, 0, f, 14);
  spray.material = new THREE.MeshBasicMaterial({ color: 0xbfe8f7, transparent: true, opacity: .55 });
  spray.castShadow = false;
  state.fountain = { water: fWater, spray };
  // gerbang + menara jam + penjara kecil + podium (aset lama)
  state.gate = item('gate', 0, 15.5, {}, {}, g);
  item('clocktower', 12.5, -11.5, {}, { rotY: -.5 }, g);
  item('jail', -12, 10, {}, { rotY: .7 }, g);
  item('podium', -1.2, 12.6, {}, {}, g);
  // bangku, pot, lampu mengelilingi plaza
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2 + .4, x = Math.cos(a) * 13.5, z = Math.sin(a) * 13.5 - 1;
    if (Math.abs(x) < 4 && z > 8) continue;
    bench(x, z, -a + Math.PI / 2, g); pot(Math.cos(a) * 11, Math.sin(a) * 11 - 1, g);
  }
  [[-9, -9], [9, 9], [-9, 9], [9, -9]].forEach(([x, z]) => lamp(x, z, x < 0 ? 1 : -1, g));
  // tiang bendera umbul-umbul
  state.flags = [];
  [[-14, -6], [14, -6], [-14, 6], [14, 6]].forEach(([x, z], i) => {
    cyl(.06, .08, 6.5, 0x8a8f94, x, 3.25, z, g, 8);
    const flag = box(1.5, .85, .05, [0xe94f64, 0xffcf3f, 0x3fe0c5, 0x7b5cff][i], x + .78, 5.9, z, g);
    state.flags.push(flag);
  });
  // halte bus dekat gerbang
  const halte = new THREE.Group(); halte.position.set(7.5, 0, 21); halte.rotation.y = -Math.PI / 2; g.add(halte);
  box(4.4, .16, 1.7, 0x2f6f79, 0, 2.7, 0, halte);
  [[-2, -.7], [2, -.7], [-2, .7], [2, .7]].forEach(([x, z]) => cyl(.07, .07, 2.7, 0x37474f, x, 1.35, z, halte, 8));
  box(3.6, .1, .55, 0x8a5a3b, 0, .6, -.45, halte);
  const hs = signMesh('HALTE', '#14532d', '#ffffff', 1.9, .48); hs.position.set(0, 3.15, .2); halte.add(hs);
  // lampu plaza untuk malam
  state.nightLights = [];
  [[-9, -9], [9, 9], [0, 15.5]].forEach(([x, z]) => {
    const pl = new THREE.PointLight(0xffc873, 0, 26); pl.position.set(x, 4.2, z); g.add(pl);
    state.nightLights.push(pl);
  });
  // lampu malam zona lain (jalan toko, pasar, perumahan, taman, stasiun)
  [[0, 40], [-38, 18], [-38, -32], [44, 16], [6, -62]].forEach(([x, z]) => {
    const pl = new THREE.PointLight(0xffbe6b, 0, 30); pl.position.set(x, 5, z); root.add(pl);
    state.nightLights.push(pl);
  });
}

function buildCar(x, z, rotY, color, parent) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY; parent.add(g);
  box(1.9, .62, 4.1, color, 0, .62, 0, g);
  box(1.7, .58, 2.1, 0x39505e, 0, 1.2, -.15, g);
  box(1.78, .1, 2.2, color, 0, 1.53, -.15, g);
  [[-.85, 1.35], [.85, 1.35], [-.85, -1.35], [.85, -1.35]].forEach(([wx, wz]) => {
    const w = cyl(.36, .36, .24, 0x22262b, wx, .36, wz, g, 14); w.rotation.z = Math.PI / 2;
  });
  box(1.5, .18, .08, 0xffe9a8, 0, .72, 2.06, g);
  box(1.5, .16, .08, 0xe94f64, 0, .72, -2.06, g);
  box(1.94, .14, 4.14, 0xfff6e3, 0, .38, 0, g);
  [[-.99, 1.35], [.99, 1.35], [-.99, -1.35], [.99, -1.35]].forEach(([wx, wz]) => {
    const hub = cyl(.16, .16, .26, 0xd8d8d8, wx, .36, wz, g, 10); hub.rotation.z = Math.PI / 2;
  });
  return g;
}
function buildToko(root) {
  const g = new THREE.Group(); g.name = 'zona-jalan-toko'; root.add(g);
  const presets = TA.BUILDING_PRESETS;
  const rows = [
    [-7.5, 26, 0], [7.5, 28, 1], [-7.5, 34, 2], [7.5, 36, 3], [-7.5, 42, 4],
    [7.5, 44, 5], [-7.5, 50, 6], [7.5, 52, 7], [-7.5, 58, 1], [7.5, 60, 0]
  ];
  // palet jalan toko: pastel solid jenuh + atap dalam kontras, tiap toko beda
  const tokoPalette = [
    [0xf28c4b, 0x9c3d2e], [0x4fb3bf, 0x1f5f6b], [0xf6c945, 0xb85c1e], [0xef7d9b, 0x8e2f4f],
    [0x7bc96f, 0x2e6b34], [0x9b8ce8, 0x4b3a8f], [0x5aa9e6, 0x274b7a], [0xf2a65a, 0xa34a1f],
    [0x63c7a5, 0x1f6b57], [0xe86a5e, 0x7a2e2e]
  ];
  rows.forEach(([x, z, pi], i) => {
    const props = JSON.parse(JSON.stringify(presets[pi])); props.face = x < 0 ? 1 : -1;
    props.color = tokoPalette[i][0]; props.roof = tokoPalette[i][1]; props.trim = 0xfff6e3;
    item('building', x, z, props, {}, g);
    pot(x < 0 ? -4.6 : 4.6, z + 2.2, g);
  });
  bench(-4.7, 38, Math.PI / 2, g); bench(4.7, 47, -Math.PI / 2, g);
  buildCar(-2.2, 31, 0, 0xe94f64, g); buildCar(2.2, 46, Math.PI, 0x3b6ea5, g); buildCar(-2.2, 55, 0, 0xffcf3f, g);
  tree(-11, 22, 1.1, g); tree(11, 65, 1.2, g);
}

function buildPasar(root) {
  const g = new THREE.Group(); g.name = 'zona-pasar'; g.position.set(-38, 0, 18); root.add(g);
  const floor = box(30, .14, 26, 0xc9a06b, 0, .07, 0, g); floor.castShadow = false;
  // gerbang pasar
  [[-4.5], [4.5]].forEach(([x]) => box(.6, 4.6, .6, 0x8a5a3b, x, 2.3, 13.5, g));
  box(10, .7, .7, 0xb84a39, 0, 4.7, 13.5, g);
  const ps = signMesh('PASAR', '#7a1e1a', '#ffe9a8', 4.2, .85); ps.position.set(0, 4.7, 13.9); g.add(ps);
  const tentCols = [['#e94f64', '#ffffff'], ['#3b6ea5', '#ffffff'], ['#27ae60', '#fff3d6'], ['#f39c12', '#ffffff'], ['#8e44ad', '#ffffff'], ['#16a3a3', '#ffffff']];
  const goodsCols = [0xe94f64, 0xffcf3f, 0x57c84e, 0xff8c42, 0xb388ff, 0xe74c3c];
  let n = 0;
  for (let rowI = 0; rowI < 3; rowI++) for (let colI = 0; colI < 4; colI++) {
    const x = -11.5 + colI * 7.6, z = -8.5 + rowI * 8, stall = new THREE.Group();
    stall.position.set(x, 0, z); stall.rotation.y = rowI === 1 ? Math.PI : 0; g.add(stall);
    if (TA.aoSkirt) TA.aoSkirt(4.6, 2.2, stall, [0xe94f64, 0x3b6ea5, 0x27ae60, 0xf39c12, 0x8e44ad, 0x16a3a3][n % 6]);
    box(4.6, .18, 2.2, 0x8a5a3b, 0, 1.02, 0, stall);
    box(4.6, .95, 2.0, [0x7a4a2b, 0x2f6f79, 0x9c3d2e, 0x2e6b34][n % 4], 0, .5, 0, stall);
    [[-2.2, -1], [2.2, -1], [-2.2, 1], [2.2, 1]].forEach(([px, pz]) => cyl(.06, .06, 2.9, 0x6d4c41, px, 1.45, pz, stall, 7));
    const tent = new THREE.Mesh(new THREE.ConeGeometry(3.6, 1.35, 4),
      new THREE.MeshLambertMaterial({ map: stripeTex(...tentCols[n % 6]) }));
    tent.position.y = 3.55; tent.rotation.y = Math.PI / 4; tent.scale.set(1.18, 1, .72);
    tent.castShadow = true; stall.add(tent);
    for (let c = 0; c < 4; c++) {
      const cx = -1.65 + c * 1.1;
      box(.95, .34, 1.5, 0xa9744f, cx, 1.28, 0, stall);
      for (let s = 0; s < 5; s++) {
        const ball = new THREE.Mesh(new THREE.SphereGeometry(.19, 9, 7), SM(goodsCols[(n + c) % 6]));
        ball.position.set(cx + rr(-.28, .28), 1.58, rr(-.5, .5)); ball.castShadow = true; stall.add(ball);
      }
    }
    box(.8, .8, .8, 0xa9744f, 2.9, .4, .8, stall);
    n++;
  }
  lamp(-14, 12, 1, g); lamp(14, 12, -1, g); tree(-15.5, -11, 1.25, g); tree(15.5, -11, 1.15, g);
}

function buildHouse(x, z, rotY, wall, roof, parent) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY; parent.add(g);
  if (TA.aoSkirt) TA.aoSkirt(5.6, 5, g, wall);
  box(6.3, .1, 6.4, 0x57a83e, 0, .05, .5, g).castShadow = false; // petak halaman
  box(5.85, .5, 5.25, 0x8a6a4f, 0, .25, 0, g);                    // plinth batu
  box(5.6, 3.1, 5, wall, 0, 1.8, 0, g);
  [[-2.78, -2.48], [2.78, -2.48], [-2.78, 2.48], [2.78, 2.48]].forEach(([cx, cz]) =>
    box(.24, 3.1, .24, 0xfff6e3, cx, 1.8, cz, g));                // pilaster sudut
  box(5.85, .24, 5.25, 0xfff6e3, 0, 3.42, 0, g);                  // lis atap
  const rf = cone(4.6, 2.1, roof, 0, 4.55, 0, g, 4); rf.rotation.y = Math.PI / 4; rf.scale.set(1.08, 1, .98);
  box(.5, .9, .5, 0xb85c38, 1.7, 4.9, -.9, g);                    // cerobong
  box(1.16, 2.16, .1, 0xfff6e3, -1.2, 1.28, 2.52, g);             // kusen pintu
  box(1, 2, .12, roof, -1.2, 1.25, 2.56, g);
  box(1.5, .16, .7, 0xcbb894, -1.2, .3, 2.85, g);                 // undakan
  [[1.3, 2.05], [-2.05, 2.15], [2.85, 2.05]].forEach(([wx, wy], wi) => {
    if (wi === 2) { // jendela samping
      box(.1, 1.2, 1.2, 0xfff6e3, 2.82, wy, .4, g);
      box(.12, 1.05, 1.05, 0x2e4a5e, 2.84, wy, .4, g); return;
    }
    box(1.24, 1.24, .09, 0xfff6e3, wx, wy, 2.52, g);              // kusen jendela
    box(1.05, 1.05, .11, 0x2e4a5e, wx, wy, 2.54, g);
    box(.07, 1.05, .12, 0xfff6e3, wx, wy, 2.55, g);
    box(.34, 1.15, .07, roof, wx - .82, wy, 2.52, g);             // daun jendela
    box(.34, 1.15, .07, roof, wx + .82, wy, 2.52, g);
    box(1.35, .14, .3, 0xe86a5e, wx, wy - .72, 2.62, g);          // kotak bunga
  });
  for (let i = 0; i < 3; i++) box(.85, .09, .6, 0xe3d7bd, -1.2, .1, 3.55 + i * .62, g).castShadow = false; // jalan setapak
  box(1.7, .75, .8, 0x2e7d32, 2.3, .42, 3.4, g);                  // pagar tanaman
  box(1.4, .65, .8, 0x388e3c, -2.7, .38, 3.3, g);
  box(1.9, .14, 1.2, roof, -1.2, 2.55, 2.95, g); // kanopi teras
  // pagar depan + gerbang kecil
  for (let i = 0; i < 9; i++) { if (i === 3) continue; box(.14, .95, .08, 0xf5efe2, -3.6 + i * .9, .48, 4.6, g); }
  box(7.4, .12, .07, 0xf5efe2, 0, .78, 4.6, g);
  pot(2.6, 3.6, g);
  return g;
}
function buildPerumahan(root) {
  const g = new THREE.Group(); g.name = 'zona-perumahan'; root.add(g);
  const walls = [0xf6d9a8, 0xf2a7bb, 0xa9dcb2, 0x8fc1ec, 0xfbd35e, 0xcdbcf0, 0xf4b183, 0xb5dd8f];
  const roofs = [0xa63a2a, 0x1f6b6b, 0x4a7a2e, 0x8e2f23, 0x5e4b8b, 0x9c5518, 0x2e5e8c, 0xb84a39];
  const spots = [
    [-52, -44, Math.PI / 2], [-52, -34, Math.PI / 2], [-52, -24, Math.PI / 2],
    [-24, -44, -Math.PI / 2], [-24, -34, -Math.PI / 2], [-24, -24, -Math.PI / 2],
    [-64, -30, Math.PI / 2], [-64, -44, Math.PI / 2]
  ];
  spots.forEach(([x, z, rot], i) => {
    buildHouse(x, z, rot, walls[i % 8], roofs[i % 6], g);
    tree(x + (rot > 0 ? -4 : 4), z + 4.5, rr(.95, 1.3), g);
  });
  // jalan lingkungan + pos ronda
  road(-38, -34, 5.5, 34, g);
  const pos = new THREE.Group(); pos.position.set(-31, 0, -16); pos.rotation.y = -.6; g.add(pos);
  box(3.2, .5, 2.6, 0x8a5a3b, 0, .8, 0, pos);
  [[-1.45, -1.15], [1.45, -1.15], [-1.45, 1.15], [1.45, 1.15]].forEach(([x, z]) => cyl(.08, .08, 2.2, 0x6d4c41, x, 1.6, z, pos, 7));
  const pr = cone(2.9, 1.3, 0xb84a39, 0, 3.35, 0, pos, 4); pr.rotation.y = Math.PI / 4;
  const prs = signMesh('POS RONDA', '#14532d', '#ffffff', 2.2, .5); prs.position.set(0, 2.45, 1.36); pos.add(prs);
  const kentongan = cyl(.17, .2, 1.05, 0xa9744f, 1.8, 1.6, 1.1, pos, 10);
  lamp(-34.5, -24, 1, g); lamp(-41.5, -42, -1, g);
}

function buildSekolah(root, state) {
  const g = new THREE.Group(); g.name = 'zona-sekolah'; g.position.set(42, 0, -38); root.add(g);
  // gedung utama 2 lantai menghadap selatan (+z)
  if (TA.aoSkirt) { const ao = TA.aoSkirt(22, 7, g, 0xf6d9a8); ao.position.z = -6; }
  box(22.4, .7, 7.4, 0xb85c38, 0, .35, -6, g); box(22, 7.5, 7, 0xf6d9a8, 0, 3.75, -6, g); box(22.15, .45, 7.15, 0xfff6e3, 0, 5.05, -6, g);
  box(23, .5, 8, 0xb84a39, 0, 7.7, -6, g);
  const rf = cone(9, 2.6, 0x9c3d2e, 0, 9.2, -6, g, 4); rf.rotation.y = Math.PI / 4; rf.scale.set(1.55, 1, .55);
  for (let i = 0; i < 8; i++) for (let r2 = 0; r2 < 2; r2++) {
    if (r2 === 0 && (i === 3 || i === 4)) continue;
    box(1.72, 1.92, .09, 0xfff6e3, -9.6 + i * 2.75, 2.1 + r2 * 3.2, -2.46, g); box(1.5, 1.7, .12, (i + r2) % 4 ? 0x2e4a5e : 0xffe9a8, -9.6 + i * 2.75, 2.1 + r2 * 3.2, -2.44, g);
  }
  box(2.6, 3.1, .16, 0x5d4037, 0, 1.55, -2.44, g);
  box(5.5, .22, 2.2, 0x2f6f79, 0, 3.5, -1.6, g);
  const ss = signMesh('SEKOLAH', '#14532d', '#ffe9a8', 6.5, 1.1); ss.position.set(0, 6.4, -2.4); g.add(ss);
  // sayap kelas
  box(7.3, .6, 6.3, 0x5e7a9c, -15.5, .3, -5, g); box(7, 4.6, 6, 0x8fc1ec, -15.5, 2.3, -5, g); box(7.15, .35, 6.15, 0xfff6e3, -15.5, 4.45, -5, g);
  const rf2 = cone(5.6, 1.9, 0x2f6f79, -15.5, 5.55, -5, g, 4); rf2.rotation.y = Math.PI / 4;
  for (let i = 0; i < 3; i++) box(1.3, 1.5, .12, 0x39505e, -17.7 + i * 2.2, 2.5, -1.94, g);
  // lapangan + garis
  const court = box(20, .12, 13, 0xd1603a, 0, .06, 6, g); court.castShadow = false;
  box(20, .05, .3, 0xffffff, 0, .14, 6, g).castShadow = false;
  const circ = new THREE.Mesh(new THREE.TorusGeometry(2.4, .09, 6, 32), SM(0xffffff));
  circ.rotation.x = Math.PI / 2; circ.position.set(0, .15, 6); g.add(circ);
  // ring basket
  cyl(.08, .08, 3.6, 0x37474f, 8.6, 1.8, 6, g, 8);
  box(1.5, 1.05, .1, 0xf5efe2, 8.05, 3.55, 6, g).rotation.y = Math.PI / 2;
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(.34, .045, 6, 18), SM(0xe94f64));
  hoop.rotation.x = Math.PI / 2; hoop.position.set(7.55, 3.25, 6); g.add(hoop);
  // tiang bendera merah-putih
  cyl(.07, .09, 9, 0xd8d8d8, -7.5, 4.5, 1.5, g, 8);
  cyl(1.1, 1.3, .5, 0xe8dcc4, -7.5, .25, 1.5, g, 14);
  const flagG = new THREE.Group(); flagG.position.set(-7.5, 8.15, 1.5); g.add(flagG);
  box(2.3, .55, .05, 0xd33a30, 1.18, .28, 0, flagG);
  box(2.3, .55, .05, 0xffffff, 1.18, -.28, 0, flagG);
  state.flags.push(flagG);
  // pagar + gerbang sekolah
  for (let x = -17; x <= 17; x += 1.7) { if (Math.abs(x) < 2.6) continue; box(.13, 1.5, .13, 0x2f6f79, x, .75, 13.5, g); }
  box(34, .12, .1, 0x2f6f79, 0, 1.42, 13.5, g);
  tree(-13, 10.5, 1.3, g); tree(13.5, 10.5, 1.2, g); tree(16, -9, 1.35, g); tree(-19, 2, 1.1, g);
  bench(5.5, 12, Math.PI, g); bench(-4, 12, Math.PI, g);
}

function buildTaman(root, state) {
  const g = new THREE.Group(); g.name = 'zona-taman'; g.position.set(44, 0, 16); root.add(g);
  // jalan setapak melingkar
  const path = new THREE.Mesh(new THREE.RingGeometry(9.5, 11.5, 40),
    new THREE.MeshStandardMaterial({ color: 0xd9c9a8, roughness: 1 }));
  path.rotation.x = -Math.PI / 2; path.position.y = .05; path.receiveShadow = true; g.add(path);
  road(0, 0, 0, 0, g).visible = false;
  // kolam
  const pond = new THREE.Mesh(new THREE.CircleGeometry(6.4, 36),
    new THREE.MeshStandardMaterial({ color: 0x1f9bd1, roughness: .15, transparent: true, opacity: .92 }));
  pond.rotation.x = -Math.PI / 2; pond.position.set(2, .09, -1); pond.scale.set(1.25, .85, 1);
  pond.receiveShadow = true; g.add(pond);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(6.4, .3, 8, 40), SM(0xcbb894));
  rim.rotation.x = Math.PI / 2; rim.position.set(2, .12, -1); rim.scale.set(1.25, .85, 1); g.add(rim);
  state.pond = pond;
  // jembatan kecil melengkung di atas kolam
  const br = new THREE.Group(); br.position.set(2, 0, -1); br.rotation.y = .5; g.add(br);
  for (let i = 0; i < 9; i++) {
    const t = i / 8, x = -5.6 + t * 11.2, y = .45 + Math.sin(t * Math.PI) * 1.15;
    const plank = box(1.45, .16, 2.2, 0xa9744f, x, y, 0, br);
    plank.rotation.z = Math.cos(t * Math.PI) * .34;
    box(.12, .85, .12, 0x6d4c41, x, y + .45, -1.02, br);
    box(.12, .85, .12, 0x6d4c41, x, y + .45, 1.02, br);
  }
  // gazebo
  const gz = new THREE.Group(); gz.position.set(-10.5, 0, -8); g.add(gz);
  cyl(2.9, 3.1, .35, 0xe8dcc4, 0, .18, 0, gz, 8);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    cyl(.09, .09, 2.7, 0x6d4c41, Math.cos(a) * 2.45, 1.7, Math.sin(a) * 2.45, gz, 7);
  }
  cone(3.9, 1.7, 0xb84a39, 0, 3.9, 0, gz, 6);
  bench(0, 0, .4, gz);
  // pohon rindang + bangku + lampu + pot
  [[-13, 4], [-9, 10], [0, 13], [10, 11], [14, 3], [13, -8], [6, -12], [-5, -13], [-14, -4]]
    .forEach(([x, z]) => tree(x, z, rr(1.15, 1.55), g));
  bench(-7, 8.5, 2.4, g); bench(9.5, 7.5, -2.2, g); bench(0, -11.5, 0, g);
  lamp(-11, 0, 1, g); lamp(12.5, -3, -1, g); lamp(2, 12.5, 1, g);
  pot(-4, 10.5, g); pot(8, -10, g); pot(-12.5, -11, g);
  // bebek di kolam
  [[0, -3], [4.5, 1]].forEach(([x, z]) => {
    const duck = new THREE.Group(); duck.position.set(x, .22, z); duck.rotation.y = rr(0, 6); g.add(duck);
    const body = new THREE.Mesh(new THREE.SphereGeometry(.34, 12, 9), SM(0xffffff));
    body.scale.set(1.25, .8, .9); body.castShadow = true; duck.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(.2, 10, 8), SM(0xffffff));
    head.position.set(.38, .3, 0); duck.add(head);
    cone(.12, .3, 0xf39c12, .6, .28, 0, duck, 8).rotation.z = -Math.PI / 2;
  });
}

function buildSungai(root, state) {
  const g = new THREE.Group(); g.name = 'zona-sungai'; root.add(g);
  const waterTex = canvasTex(128, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1783bd'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 3;
    for (let i = 0; i < 26; i++) {
      const y = rnd() * h, x = rnd() * w;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 14, y - 5, x + 30, y); ctx.stroke();
    }
  }, 2, 26);
  const river = new THREE.Mesh(new THREE.BoxGeometry(10, .12, 178),
    new THREE.MeshStandardMaterial({ map: waterTex, roughness: .18, transparent: true, opacity: .94 }));
  river.position.set(69, .02, -6); river.receiveShadow = true; g.add(river);
  state.waterTex = waterTex;
  // tebing / bantaran pasir
  box(2.2, .5, 178, 0xd9c9a8, 63, .12, -6, g).castShadow = false;
  box(2.2, .5, 178, 0xd9c9a8, 75, .12, -6, g).castShadow = false;
  // jembatan jalan utama menyeberangi sungai (z=0)
  const br = new THREE.Group(); br.position.set(69, 0, 0); g.add(br);
  box(17, .55, 7.4, 0x9aa0a3, 0, .85, 0, br);
  road(0, 0, 17, 6.5, br).position.y = 1.16;
  [-3.55, 3.55].forEach(z => {
    box(17, .18, .3, 0xb84a39, 0, 2.05, z, br);
    for (let x = -8; x <= 8; x += 2) box(.16, 1, .16, 0x6d4c41, x, 1.6, z, br);
  });
  [[-6.5], [6.5]].forEach(([x]) => box(1.4, 1.1, 6.8, 0x8a8f94, x, .3, 0, br));
  // jembatan pejalan kaki kecil di utara
  const br2 = new THREE.Group(); br2.position.set(69, 0, -34); g.add(br2);
  for (let i = 0; i < 9; i++) {
    const t = i / 8, x = -6.4 + t * 12.8, y = .6 + Math.sin(t * Math.PI) * 1.5;
    const plank = box(1.6, .16, 2.4, 0xa9744f, x, y, 0, br2);
    plank.rotation.z = Math.cos(t * Math.PI) * .38;
    box(.12, .9, .12, 0x6d4c41, x, y + .5, -1.1, br2);
    box(.12, .9, .12, 0x6d4c41, x, y + .5, 1.1, br2);
  }
  // batu sungai + pohon bantaran + perahu kecil
  for (let i = 0; i < 14; i++) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rr(.35, .8)), SM(0x9aa0a3));
    rock.position.set(rr(65, 73), .15, rr(-80, 70)); rock.castShadow = true; g.add(rock);
  }
  [[61, -20], [61, 14], [61, -52], [77, -14], [77, 22], [77, -44]].forEach(([x, z]) => tree(x, z, rr(1.1, 1.45), g));
  const boat = new THREE.Group(); boat.position.set(68, .18, 26); boat.rotation.y = .25; g.add(boat);
  box(1.7, .55, 4.6, 0xb84a39, 0, .28, 0, boat);
  box(1.35, .3, 4.1, 0xe8dcc4, 0, .62, 0, boat);
  cyl(.06, .06, 2.6, 0x6d4c41, 0, 1.7, 0, boat, 7);
  const sail = box(.06, 1.9, 1.7, 0xffffff, 0, 1.85, .85, boat);
  state.boat = boat;
}

function buildBukit(root) {
  const g = new THREE.Group(); g.name = 'zona-bukit'; root.add(g);
  const hill = cone(26, 15, 0x2c7027, -72, 7.2, -64, g, 26); hill.castShadow = false;
  const hill2 = cone(17, 9.5, 0x337d2c, -52, 4.5, -76, g, 22); hill2.castShadow = false;
  const hill3 = cone(14, 7.5, 0x2f7529, -88, 3.5, -42, g, 20); hill3.castShadow = false;
  // pohon besar di puncak
  const big = tree(-72, -64, 3.1, g); big.position.y = 13.6;
  // jalan setapak naik (kotak-kotak menanjak)
  for (let i = 0; i < 12; i++) {
    const t = i / 11, a = .8 + t * 2.4, r = 23 - t * 18;
    const step = box(2.6, .3, 1.7, 0xd9c9a8, -72 + Math.cos(a) * r, .6 + t * 12.4, -64 + Math.sin(a) * r, g);
    step.rotation.y = -a; step.castShadow = false;
  }
  // pagar pandang + bangku + bendera puncak
  bench(-68.5, -60.5, 2.2, g).position.y = 13.2;
  cyl(.06, .08, 5, 0x8a8f94, -75.5, 16, -66, g, 8);
  box(1.9, .6, .05, 0xd33a30, -74.5, 18.1, -66, g);
  box(1.9, .6, .05, 0xffffff, -74.5, 17.5, -66, g);
  // pohon & batu di lereng
  for (let i = 0; i < 16; i++) {
    const a = rr(0, Math.PI * 2), r = rr(10, 23);
    const x = -72 + Math.cos(a) * r, z = -64 + Math.sin(a) * r;
    if (x > -46 || z > -40) continue;
    const t = tree(x, z, rr(.8, 1.2), g);
    t.position.y = Math.max(0, 14.4 * (1 - r / 26)) - .4;
  }
  for (let i = 0; i < 8; i++) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rr(.5, 1.1)), SM(0x9aa0a3));
    const a = rr(0, Math.PI * 2), r = rr(14, 24);
    rock.position.set(-72 + Math.cos(a) * r, Math.max(.2, 14.4 * (1 - r / 26)), -64 + Math.sin(a) * r);
    rock.castShadow = true; g.add(rock);
  }
}

function buildSawah(root) {
  const g = new THREE.Group(); g.name = 'zona-sawah'; root.add(g);
  const paddyCols = [0x5cb83a, 0x74cc46, 0x4aa832, 0x8fd94e];
  let n = 0;
  for (let rowI = 0; rowI < 4; rowI++) for (let colI = 0; colI < 3; colI++) {
    const x = -66 + colI * 17, z = 42 + rowI * 8.5, y = .25 + (3 - rowI) * .55;
    box(16, y, 7.6, 0x7a5a36, x, y / 2, z, g).castShadow = false; // pematang tanah
    const water = box(15.2, .1, 6.9, 0x45aedd, x, y + .05, z, g);
    water.material = new THREE.MeshStandardMaterial({ color: 0x45aedd, roughness: .12, transparent: true, opacity: .92 });
    water.castShadow = false;
    // rumpun padi (instanced per petak digabung global di bawah)
    n++;
  }
  // rumpun padi instanced di semua petak
  const riceN = 1300;
  const rice = new THREE.InstancedMesh(new THREE.ConeGeometry(.2, .95, 6),
    new THREE.MeshLambertMaterial({ color: 0xffffff }), riceN);
  const dummy = new THREE.Object3D(); const cols = paddyCols.map(c => new THREE.Color(c));
  for (let i = 0; i < riceN; i++) {
    const colI = Math.floor(rnd() * 3), rowI = Math.floor(rnd() * 4);
    const x = -66 + colI * 17 + rr(-7.2, 7.2), z = 42 + rowI * 8.5 + rr(-3.1, 3.1);
    const y = .25 + (3 - rowI) * .55;
    dummy.position.set(x, y + .52, z); dummy.rotation.set(rr(-.12, .12), rr(0, 3), rr(-.12, .12));
    const s = rr(.8, 1.35); dummy.scale.set(s, s, s); dummy.updateMatrix();
    rice.setMatrixAt(i, dummy.matrix); rice.setColorAt(i, cols[i % 4]);
  }
  g.add(rice);
  // gubuk sawah
  const hut = new THREE.Group(); hut.position.set(-38, 0, 66); hut.rotation.y = .5; g.add(hut);
  [[-1.5, -1.2], [1.5, -1.2], [-1.5, 1.2], [1.5, 1.2]].forEach(([x, z]) => cyl(.09, .09, 2.4, 0x6d4c41, x, 1.2, z, hut, 7));
  box(3.8, .22, 3.2, 0xa9744f, 0, 1.15, 0, hut);
  const hr = cone(3.4, 1.5, 0xc9a64a, 0, 3.2, 0, hut, 4); hr.rotation.y = Math.PI / 4;
  // orang-orangan sawah
  const sc = new THREE.Group(); sc.position.set(-56, 1.9, 50); g.add(sc);
  cyl(.07, .07, 2.6, 0x6d4c41, 0, 0, 0, sc, 7);
  box(1.9, .14, .14, 0x6d4c41, 0, .75, 0, sc);
  box(.85, 1.15, .4, 0xe8742a, 0, .25, 0, sc);
  const shead = new THREE.Mesh(new THREE.SphereGeometry(.36, 12, 9), SM(0xe8cf9a));
  shead.position.y = 1.25; shead.castShadow = true; sc.add(shead);
  cone(.62, .42, 0xc9a64a, 0, 1.62, 0, sc, 12);
  tree(-76, 38, 1.4, g); tree(-30, 74, 1.25, g); tree(-78, 68, 1.2, g);
}

function buildStasiun(root) {
  const g = new THREE.Group(); g.name = 'zona-stasiun'; root.add(g);
  // rel kereta timur-barat z=-70
  box(150, .22, 3.4, 0x8a7a68, 0, .11, -70, g).castShadow = false;
  [-.75, .75].forEach(dz => box(150, .14, .16, 0xb8bcc0, 0, .3, -70 + dz, g).castShadow = false);
  const sleepers = new THREE.InstancedMesh(BG(.34, .1, 2.5), SM(0x5d4037), 110);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 110; i++) {
    dummy.position.set(-74 + i * 1.36, .24, -70); dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1); dummy.updateMatrix(); sleepers.setMatrixAt(i, dummy.matrix);
  }
  g.add(sleepers);
  // peron + bangunan stasiun
  box(34, .65, 4.2, 0xd8d2c4, 6, .33, -66.2, g);
  box(34, .1, .5, 0xffcf3f, 6, .68, -67.9, g).castShadow = false;
  const st = new THREE.Group(); st.position.set(-4, 0, -61.5); g.add(st);
  if (TA.aoSkirt) TA.aoSkirt(15, 6, st, 0xf6d9a8);
  box(15.4, .6, 6.4, 0x8a6a4f, 0, .3, 0, st); box(15, 4.6, 6, 0xf6d9a8, 0, 2.3, 0, st); box(15.15, .4, 6.15, 0xfff6e3, 0, 4.35, 0, st);
  const srf = cone(7.6, 2.4, 0x2f6f79, 0, 5.8, 0, st, 4); srf.rotation.y = Math.PI / 4; srf.scale.set(1.35, 1, .62);
  for (let i = 0; i < 5; i++) box(1.7, 2.1, .12, 0x39505e, -5.6 + i * 2.8, 2.2, 3.03, st);
  box(2.2, 3, .16, 0x5d4037, 0, 1.5, 3.03, st);
  const ssign = signMesh('STASIUN', '#0b4d45', '#ffd98a', 6.5, 1.05); ssign.position.set(0, 4.05, 3.06); st.add(ssign);
  box(16.5, .18, 3.4, 0x37474f, 0, 3.35, 4.4, st); // kanopi peron
  // kereta: lokomotif + 2 gerbong
  const train = new THREE.Group(); train.position.set(20, 0, -70); g.add(train);
  const wagon = (x, color, loco) => {
    const w = new THREE.Group(); w.position.x = x; train.add(w);
    box(10.5, 2.5, 2.7, color, 0, 1.95, 0, w);
    box(10.7, .35, 2.9, 0xf5efe2, 0, 3.35, 0, w);
    box(10.5, .7, 2.72, 0xf5efe2, 0, 2.55, 0, w);
    for (let i = 0; i < 6; i++) box(1.15, .85, .1, 0x39505e, -4.1 + i * 1.65, 2.55, 1.38, w);
    [[-3.8, -1], [3.8, -1], [-3.8, 1], [3.8, 1]].forEach(([wx, wz]) => {
      const wheel = cyl(.52, .52, .22, 0x22262b, wx, .52, wz * .78, w, 14); wheel.rotation.x = Math.PI / 2;
    });
    if (loco) {
      box(2.2, 1.5, 2.5, 0x37474f, 5.6, 1.45, 0, w);
      cyl(.34, .42, 1, 0x22262b, 4.6, 3.9, 0, w, 12);
      const lampM = new THREE.Mesh(new THREE.SphereGeometry(.3, 12, 10),
        new THREE.MeshBasicMaterial({ color: 0xffe9a8 }));
      lampM.position.set(6.75, 1.9, 0); w.add(lampM);
    }
    return w;
  };
  wagon(0, 0xd33a30, true); wagon(-11.4, 0x3b6ea5); wagon(-22.8, 0x27ae60);
  // palang pintu perlintasan + rambu
  [[-4.6, -66.8], [4.6, -73.2]].forEach(([x, z]) => {
    cyl(.09, .09, 3.4, 0xd8d8d8, x, 1.7, z, g, 8);
    box(4.6, .2, .2, 0xd33a30, x + (x < 0 ? 2.1 : -2.1), 3.15, z, g);
    box(.5, .5, .14, 0xd33a30, x, 3.7, z, g);
  });
  bench(12, -65.2, Math.PI, g); bench(18, -65.2, Math.PI, g); lamp(6, -64.6, 1, g);
  tree(-16, -60, 1.25, g); tree(30, -62, 1.15, g);
}

function palmTree(x, z, s, parent) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s || 1); parent.add(g);
  let px = 0, py = 0;
  for (let i = 0; i < 5; i++) {
    const seg = cyl(.17 - i * .015, .2 - i * .015, 1.05, 0x8a6a45, px, py + .5, 0, g, 8);
    seg.rotation.z = -.13; px += .14; py += 1;
  }
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2;
    const leaf = box(2.5, .09, .55, i % 2 ? 0x3e9c35 : 0x4cb944, px + Math.cos(a) * 1.15, py + .42, Math.sin(a) * 1.15, g);
    leaf.rotation.y = -a; leaf.rotation.z = Math.cos(a) * -.38; leaf.rotation.x = Math.sin(a) * .38;
  }
  [[.22, -.2], [-.18, .22]].forEach(([dx, dz]) => {
    const coco = new THREE.Mesh(new THREE.SphereGeometry(.2, 10, 8), SM(0x6d4c41));
    coco.position.set(px + dx, py - .12, dz); coco.castShadow = true; g.add(coco);
  });
  return g;
}
function buildPantai(root, state) {
  const g = new THREE.Group(); g.name = 'zona-pantai'; root.add(g);
  const sandTex = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#eed9a4'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(180,145,80,.35)' : 'rgba(255,250,230,.5)';
      ctx.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
  }, 40, 4);
  const sand = new THREE.Mesh(new THREE.BoxGeometry(210, .16, 13),
    new THREE.MeshStandardMaterial({ map: sandTex, roughness: 1 }));
  sand.position.set(0, .05, 79.5); sand.receiveShadow = true; g.add(sand);
  const seaTex = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#0f74b5'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 3;
    for (let i = 0; i < 30; i++) {
      const y = rnd() * h, x = rnd() * w;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 18, y - 6, x + 38, y); ctx.stroke();
    }
  }, 30, 3);
  const sea = new THREE.Mesh(new THREE.BoxGeometry(210, .14, 22),
    new THREE.MeshStandardMaterial({ map: seaTex, roughness: .15, transparent: true, opacity: .96 }));
  sea.position.set(0, .1, 95); sea.receiveShadow = true; g.add(sea);
  state.seaTex = seaTex;
  // garis buih ombak
  state.foam = [];
  for (let i = 0; i < 3; i++) {
    const foam = box(210, .05, .55, 0xffffff, 0, .2, 85.4 + i * 2.6, g);
    foam.material = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .75 - i * .18 });
    foam.castShadow = false; state.foam.push(foam);
  }
  // payung pantai + tikar + bola
  const umbCols = [0xe94f64, 0xffcf3f, 0x3fe0c5, 0xff8c42, 0x7b5cff];
  [[8, 79], [20, 81], [34, 78.5], [47, 80.5], [-14, 80], [-30, 78.5]].forEach(([x, z], i) => {
    cyl(.05, .05, 2.6, 0xf5efe2, x, 1.3, z, g, 7).rotation.z = .16;
    cone(1.9, .75, umbCols[i % 5], x + .42, 2.75, z, g, 10);
    box(2.4, .07, 1.5, umbCols[(i + 2) % 5], x + .4, .16, z + 1.3, g).castShadow = false;
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(.5, 16, 12), SM(0xe94f64));
  ball.position.set(26, .62, 80); ball.castShadow = true; g.add(ball);
  [[2, 76.5, 1.15], [15, 75.5, 1.3], [41, 76, 1.2], [56, 77, 1.05], [-22, 76, 1.25], [-44, 77.5, 1.1], [64, 76.5, 1.2]]
    .forEach(([x, z, s]) => palmTree(x, z, s, g));
  // menara penjaga pantai
  const tower = new THREE.Group(); tower.position.set(28, 0, 76.5); g.add(tower);
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, z]) => {
    const leg = cyl(.09, .09, 3.6, 0xf5efe2, x * .85, 1.8, z * .85, tower, 7);
    leg.rotation.z = x * .1; leg.rotation.x = -z * .1;
  });
  box(2.9, 1.9, 2.9, 0xffffff, 0, 4.5, 0, tower);
  box(3.1, .5, 3.1, 0xd33a30, 0, 5.05, 0, tower);
  cone(2.7, 1.2, 0xd33a30, 0, 6.05, 0, tower, 4).rotation.y = Math.PI / 4;
  box(1.7, 1, .1, 0x39505e, 0, 4.7, 1.48, tower);
  // perahu nelayan di pasir + dermaga kecil
  const boat = new THREE.Group(); boat.position.set(-6, .25, 83); boat.rotation.y = .7; g.add(boat);
  box(2, .7, 5.6, 0x3b6ea5, 0, .35, 0, boat);
  box(1.6, .35, 5, 0xe8dcc4, 0, .8, 0, boat);
  cone(.85, 1.6, 0x3b6ea5, 0, .7, 3.2, boat, 4).rotation.x = Math.PI / 2;
  const pier = new THREE.Group(); pier.position.set(52, 0, 86); g.add(pier);
  box(2.6, .22, 13, 0xa9744f, 0, .85, 0, pier);
  for (let z = -5.5; z <= 5.5; z += 2.75) { cyl(.11, .11, 1.1, 0x6d4c41, -1.05, .35, z, pier, 7); cyl(.11, .11, 1.1, 0x6d4c41, 1.05, .35, z, pier, 7); }
}

function buildScatter(root, state) {
  // awan melayang
  state.clouds = [];
  for (let i = 0; i < 16; i++) {
    const c = item('cloud', rr(-95, 95), rr(-95, 85), {}, {}, root);
    c.position.y = rr(36, 52); c.scale.setScalar(rr(.9, 1.5));
    state.clouds.push(c);
    if (c.userData.cloudMats) (state.cloudMats = state.cloudMats || []).push(...c.userData.cloudMats);
  }
  // bunga + batu tersebar (instanced)
  const dummy = new THREE.Object3D();
  const flowers = new THREE.InstancedMesh(BG(.2, .2, .2),
    new THREE.MeshLambertMaterial({ color: 0xffffff }), 420);
  const cols = [0xe94f64, 0xffcf3f, 0xff8fab, 0xffffff, 0xb388ff, 0xff8c42].map(c => new THREE.Color(c));
  let placed = 0, guard = 0;
  while (placed < 420 && guard++ < 6000) {
    const x = rr(-92, 92), z = rr(-92, 74);
    if (Math.abs(x) < 5.5 || Math.abs(z) < 5.5) continue;         // jangan di jalan utama
    if (x > 62 && x < 76) continue;                                // jangan di sungai
    if (Math.hypot(x, z + 1) < 17.5) continue;                     // jangan di plaza
    dummy.position.set(x, .16, z); dummy.rotation.set(0, rr(0, 3), 0);
    dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    flowers.setMatrixAt(placed, dummy.matrix); flowers.setColorAt(placed, cols[placed % 6]);
    placed++;
  }
  flowers.count = placed; root.add(flowers);
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.26), SM(0x9aa0a3), 90);
  placed = 0; guard = 0;
  while (placed < 90 && guard++ < 3000) {
    const x = rr(-92, 92), z = rr(-92, 74);
    if (Math.abs(x) < 5.5 || Math.abs(z) < 5.5 || (x > 62 && x < 76)) continue;
    dummy.position.set(x, .12, z); dummy.rotation.set(rr(0, 3), rr(0, 3), 0);
    const s = rr(.6, 1.8); dummy.scale.set(s, s * .7, s); dummy.updateMatrix();
    rocks.setMatrixAt(placed, dummy.matrix); placed++;
  }
  rocks.count = placed; rocks.castShadow = true; root.add(rocks);
  // petak rumput variasi hijau (instanced, flat) supaya tanah tidak monoton
  const patches = new THREE.InstancedMesh(BG(1, .05, 1),
    new THREE.MeshLambertMaterial({ color: 0xffffff }), 240);
  const pcols = [0x4fa238, 0x499634, 0x54aa3d, 0x4da337, 0x57ad40].map(c => new THREE.Color(c));
  placed = 0; guard = 0;
  while (placed < 240 && guard++ < 5000) {
    const x = rr(-98, 98), z = rr(-98, 72);
    if (Math.abs(x) < 6 || Math.abs(z) < 6 || (x > 61 && x < 77)) continue;
    if (Math.hypot(x, z + 1) < 17.5) continue;
    dummy.position.set(x, .035, z); dummy.rotation.set(0, rr(0, 3), 0);
    dummy.scale.set(rr(3, 7.5), 1, rr(2.5, 6)); dummy.updateMatrix();
    patches.setMatrixAt(placed, dummy.matrix); patches.setColorAt(placed, pcols[placed % 5]);
    placed++;
  }
  patches.count = placed; patches.receiveShadow = true; root.add(patches);
  // pohon pengisi lahan kosong
  const fillSpots = [
    [-18, -58], [20, -52], [-58, -8], [56, -58], [-16, 34], [18, 68], [56, 40], [-58, 30],
    [24, -20], [-20, -14], [58, 62], [-84, 8], [84, -64], [84, 44], [-84, -24], [16, -80]
  ];
  fillSpots.forEach(([x, z]) => tree(x, z, rr(1, 1.5), root));
}

function buildCharacters(root, state) {
  state.characters = [];
  const warnaWarga = [0xe94f64, 0x12a3a3, 0xf39c12, 0x7b5cff, 0x27ae60, 0x3b6ea5, 0xef7d9b, 0x16a3a3];
  let wargaKe = 0;
  const skinWarga = ['pemadam','petani','baker','skater-cewe','kakek','streetwear','pink-hoodie','gamer-cowo','anak-sekolah','mekanik','skater-cowo','gamer-cewe'];
  const add = (type, x, z, rotY, props) => {
    if (global.Blokman) { // karakter blok ber-skin komunitas, sendi lengkap
      const skin = type === 'officer' ? 'pemadam' : skinWarga[wargaKe % skinWarga.length];
      wargaKe++;
      const wadah = { isStickman: true, grup: new THREE.Group(), update() {} };
      wadah.grup.position.set(x, 0, z); wadah.grup.rotation.y = rotY || 0;
      root.add(wadah.grup); state.characters.push(wadah);
      global.Blokman.muat(skin, { tinggi: 2.6 }).then(b => {
        wadah.grup.add(b.grup); wadah.update = dt => b.update(dt); wadah.blok = b;
      }).catch(() => {});
      return wadah;
    }
    if (global.Stickman) { // stickman lentur menggantikan warga blocky kaku
      const preset = type === 'officer' ? global.Stickman.VARIAN.worker
        : Object.assign({}, global.Stickman.VARIAN[['female-a', 'female-d', 'male-a'][wargaKe % 3]],
            { warna: warnaWarga[wargaKe % warnaWarga.length] });
      wargaKe++;
      const st = global.Stickman.buatKarakterStickman(preset);
      st.grup.position.set(x, 0, z); st.grup.rotation.y = rotY || 0;
      st.isStickman = true;
      root.add(st.grup); state.characters.push(st); return st;
    }
    const c = item(type, x, z, props || (type === 'officer' ? { role: 'officer' } : TA.randomCitizenProps()),
      { rotY: rotY || 0 }, root);
    state.characters.push(c); return c;
  };
  add('officer', 0, 12.8, 0);
  add('citizen', 0, 19.2, Math.PI, { role: 'citizen', skin: '#d99e6a', hair: 0x26221f, hairStyle: 'acak', pants: 0x2c3e50, fabricIndex: 0 });
  add('citizen', .4, 20.8, Math.PI, { role: 'citizen', skin: '#f6cfa5', hair: 0xe550a5, hairStyle: 'panjang', pants: 0x34495e, fabricIndex: 1 });
  add('citizen', -3.4, -6.5, 2.4); add('citizen', 4.5, 4, -2.2);           // alun-alun
  add('citizen', -4.7, 33, 1.4); add('citizen', 4.7, 49, -1.5);           // jalan toko
  add('citizen', -34, 24, 3.1); add('citizen', -43, 12, .4);              // pasar
  add('citizen', -36, -30, 0);                                            // perumahan
  add('citizen', 38, -30, 2.8); add('citizen', 46, -31, -2.6);            // sekolah
  add('citizen', 40, 24, .8); add('citizen', 50, 10, -1.2);               // taman
  add('citizen', 60, 3.5, 1.57);                                          // sungai
  add('citizen', -49, 46, .6);                                            // sawah
  add('citizen', 14, -65.4, 3.14); add('citizen', 17.5, -65.4, 3.14);     // stasiun
  add('citizen', 23, 80.5, 0); add('citizen', 37, 79.5, -.5);             // pantai
}

/* ---------- API utama ---------- */
function buildKotaLuas(scene, opts) {
  opts = opts || {};
  seed = 20261210; itemSeq = 1;
  const root = new THREE.Group(); root.name = 'kota-luas'; scene.add(root);
  const state = { flags: [], clouds: [], characters: [], nightLights: [] };
  buildBase(scene, root, state);
  buildRoads(root);
  buildAlun(root, state);
  buildToko(root);
  buildPasar(root);
  buildPerumahan(root);
  buildSekolah(root, state);
  buildTaman(root, state);
  buildSungai(root, state);
  buildBukit(root);
  buildSawah(root);
  buildStasiun(root);
  buildPantai(root, state);
  buildScatter(root, state);
  if (opts.characters !== false) buildCharacters(root, state);

  const MODES = {
    siang: { bg: 0x79c7e8, fog: 0xa8d8e8, fogNear: 175, fogFar: 450, hemi: .55, hemiSky: 0xdff2ff, hemiGround: 0x6f7a4a, sun: 1.08, sunCol: 0xfff6e0, sunDir: [-.48, .84, .3], skyTint: 0xffffff, mountainTint: 0xffffff, cloudTint: 0xffffff, disc: [120, 130, -260], discCol: 0xfff3b0, stars: 0, lamps: 0, nightWin: false },
    sore: { bg: 0xf2a56b, fog: 0xefa97e, fogNear: 140, fogFar: 400, hemi: .42, hemiSky: 0xffd9b0, hemiGround: 0x7a5a3a, sun: .98, sunCol: 0xff9a4d, sunDir: [-.86, .34, .3], skyTint: 0xffd2a8, mountainTint: 0xd8a37e, cloudTint: 0xffe0c2, disc: [-240, 40, -150], discCol: 0xff8a3d, stars: 0, lamps: .9, nightWin: true },
    malam: { bg: 0x101f33, fog: 0x16293f, fogNear: 110, fogFar: 360, hemi: .34, hemiSky: 0x7ea8cc, hemiGround: 0x2c3a2e, sun: .3, sunCol: 0xaac8e8, sunDir: [-.4, .8, -.6], skyTint: 0x2c4a68, mountainTint: 0x39506b, cloudTint: 0x5a708c, disc: [-150, 150, -230], discCol: 0xf4f6ff, stars: .95, lamps: 1.7, nightWin: true }
  };
  // fokus bayangan: frustum shadow mengikuti titik ini supaya tajam di zona aktif
  const shadowFocus = { x: 0, z: 0, r: 58 };
  function applyShadow() {
    const m = MODES[state.mode] || MODES.siang;
    const d = new THREE.Vector3(...m.sunDir).normalize();
    const dist = shadowFocus.r * 2.4 + 60;
    state.sun.position.set(shadowFocus.x + d.x * dist, d.y * dist, shadowFocus.z + d.z * dist);
    state.sun.target.position.set(shadowFocus.x, 0, shadowFocus.z);
    const c = state.sun.shadow.camera, r = shadowFocus.r;
    if (c.left !== -r) { c.left = -r; c.right = r; c.top = r; c.bottom = -r; c.far = dist + r * 1.6; c.updateProjectionMatrix(); }
  }
  function setShadowFocus(x, z, r) {
    const nx = Math.round(x / 4) * 4, nz = Math.round(z / 4) * 4; // kuantisasi anti shimmer
    if (nx === shadowFocus.x && nz === shadowFocus.z && (!r || r === shadowFocus.r)) return;
    shadowFocus.x = nx; shadowFocus.z = nz; if (r) shadowFocus.r = r;
    applyShadow();
  }
  function setTimeOfDay(mode) {
    const m = MODES[mode] || MODES.siang;
    scene.background.setHex(m.bg); scene.fog.color.setHex(m.fog);
    scene.fog.near = m.fogNear; scene.fog.far = m.fogFar;
    state.hemi.intensity = m.hemi; state.hemi.color.setHex(m.hemiSky);
    state.hemi.groundColor.setHex(m.hemiGround);
    state.sun.intensity = m.sun; state.sun.color.setHex(m.sunCol);
    state.sky.material.color.setHex(m.skyTint);
    state.sunDisc.position.set(...m.disc); state.sunDisc.material.color.setHex(m.discCol);
    state.sunDisc.lookAt(0, 0, 0);
    state.stars.material.opacity = m.stars;
    state.nightLights.forEach(pl => { pl.intensity = m.lamps; });
    if (TA.setNightWindows) TA.setNightWindows(m.nightWin);
    (state.mountainMats || []).forEach(([mat, c]) =>
      mat.color.setHex(c).multiply(new THREE.Color(m.mountainTint)));
    (state.cloudMats || []).forEach(mat => mat.color.setHex(m.cloudTint));
    state.mode = mode;
    applyShadow();
  }
  setTimeOfDay(opts.timeOfDay || 'siang');

  function update(dt, now) {
    for (const cl of state.clouds) {
      cl.position.x += (cl.userData.cloudSpeed || .3) * dt * 1.6;
      if (cl.position.x > 115) cl.position.x = -115;
    }
    if (state.waterTex) state.waterTex.offset.y -= dt * .14;
    if (state.seaTex) state.seaTex.offset.x += dt * .02;
    if (state.foam) state.foam.forEach((f, i) => {
      f.position.z = 85.4 + i * 2.6 + Math.sin(now * .8 + i * 1.3) * .55;
    });
    if (state.fountain) {
      const s = 1 + Math.sin(now * 6) * .07;
      state.fountain.spray.scale.set(s, 1 + Math.sin(now * 7.3) * .12, s);
      state.fountain.water.position.y = .92 + Math.sin(now * 3.1) * .015;
    }
    state.flags.forEach((f, i) => { f.rotation.y = Math.sin(now * 2.2 + i * 1.7) * .16; });
    if (state.boat) { state.boat.position.y = .18 + Math.sin(now * 1.4) * .07; state.boat.rotation.z = Math.sin(now * 1.1) * .03; }
  }

  return {
    group: root, zones: ZONES, gate: state.gate, clouds: state.clouds,
    characters: state.characters, setTimeOfDay, update, setShadowFocus,
    get timeOfDay() { return state.mode; }
  };
}

global.KotaLuas = { buildKotaLuas, ZONES };
})(typeof window !== 'undefined' ? window : globalThis);
