'use strict';
/* Maker Animasi Kampung — mesin naskah + preview + render.
   Naskah JSON -> timeline deterministik: posisi kamera/karakter adalah
   fungsi dari waktu t, jadi render frame demi frame tidak patah. */
const $ = id => document.getElementById(id);
const tauri = window.__TAURI__ && window.__TAURI__.core ? window.__TAURI__.core.invoke : null;
const status = s => { $('status').textContent = s; };
const jepit = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const halus = t => t * t * (3 - 2 * t);
// Motion curve: bezier kubik dengan dua titik kontrol dari panel
// (kurvaAwal = akselerasi, kurvaAkhir = deselerasi). Bawaan = natural.
function kurvaGerak(t) {
  t = jepit(t, 0, 1);
  const a = cine('kurvaAwal', 0.35), b = cine('kurvaAkhir', 0.65);
  // bezier (0,0)-(a,a*0.4)-(b,1-(1-b)*0.4)-(1,1) dievaluasi langsung
  const u = 1 - t;
  return 3 * u * u * t * (a * 0.4) + 3 * u * t * t * (1 - (1 - b) * 0.4) + t * t * t;
}

// ---------- renderer & scene ----------
const glCanvas = document.createElement('canvas');
const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping; // highlight roll-off film
renderer.toneMappingExposure = 1.02;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87b5d9);
const camera = new THREE.PerspectiveCamera(52, 9 / 16, 0.1, 300);
const layar = $('layar'), ctx2d = layar.getContext('2d');

let panggung = null, pemeran = new Map(), efekCuaca = null;
let panggungSemua = new Map(), efekSemua = new Map(), kunciAktif = '';
let naskah = null, totalDurasi = 0, adeganMulai = [];
let tSekarang = 0, main = false, renderAktif = false, batalRender = false;
window.Cinematic = { halus: 1 };
// ---------- fisik (v1.6): state per pemeran, QC, visualisasi ----------
let fisikState = new Map();       // id -> {mesin,jarakTempuh,posSbl,tSbl,hadapHalus,jejak}
let kecepatanQC = 1;              // 0.25 | 0.5 | 1 | 2
let hasilValidator = [];
const grupViz = new THREE.Group(); grupViz.visible = false; scene.add(grupViz);
function fisikAktif() { const el = $('fisikOn'); return !el || el.checked; }
function stateFisik(id) {
  if (!fisikState.has(id))
    fisikState.set(id, { mesin: window.Fisik ? new window.Fisik.MesinKeadaan() : null,
      jarakTempuh: 0, posSbl: null, tSbl: null, hadapHalus: null, jejak: [] });
  return fisikState.get(id);
}
function resetFisik() { fisikState.clear(); if (typeof cacheJalur !== 'undefined') cacheJalur.clear(); statusJalurTerakhir = {}; }
const debuGeo = new THREE.BufferGeometry();
{
  const N = 240, posArr = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    posArr[i * 3] = (Math.sin(i * 127.1) * 43758.5 % 1) * 22;
    posArr[i * 3 + 1] = Math.abs(Math.sin(i * 311.7) * 12543.2 % 1) * 5 + 0.3;
    posArr[i * 3 + 2] = (Math.sin(i * 74.7) * 28001.8 % 1) * 18;
  }
  debuGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
}
const debu = new THREE.Points(debuGeo, new THREE.PointsMaterial({
  color: 0xfff3d8, size: 0.045, transparent: true, opacity: 0.12, depthWrite: false }));
scene.add(debu);
// Pengaturan terpusat dibuat SEBELUM runtime kamera/animasi memakainya.
// (v2.2.0: aturKamera membaca `setKamera` yang tidak pernah didefinisikan
// -> Play berhenti "setKamera is not defined" di adegan ber-target.)
const pengaturan = window.Pengaturan ? window.Pengaturan.buatPengaturan() : null;
const nilaiPengaturan = (id, bawaan) => {
  const v = pengaturan ? pengaturan.nilai(id) : undefined;
  return v === undefined ? bawaan : v;
};
const cacheElCine = new Map();
function cine(id, bawaan) {
  let el = cacheElCine.get(id);
  if (el === undefined) { el = $(id); cacheElCine.set(id, el); }
  return el ? +el.value : bawaan;
}
// Volumetric light shaft: bidang miring aditif bergradasi (cahaya masuk
// dari celah/jendela) + debu yang lebih terang di dalamnya. Sederhana
// dan ringan, bukan raymarching — cukup untuk atmosfer T480.
const grupShaft = new THREE.Group();
{
  const cnv = document.createElement('canvas'); cnv.width = 64; cnv.height = 256;
  const c = cnv.getContext('2d');
  const grad = c.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(255,236,200,0.85)');
  grad.addColorStop(0.55, 'rgba(255,226,180,0.32)');
  grad.addColorStop(1, 'rgba(255,226,180,0)');
  c.fillStyle = grad; c.fillRect(0, 0, 64, 256);
  const gradX = c.createLinearGradient(0, 0, 64, 0);
  gradX.addColorStop(0, 'rgba(0,0,0,1)'); gradX.addColorStop(0.3, 'rgba(0,0,0,0)');
  gradX.addColorStop(0.7, 'rgba(0,0,0,0)'); gradX.addColorStop(1, 'rgba(0,0,0,1)');
  c.globalCompositeOperation = 'destination-out'; c.fillStyle = gradX; c.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(cnv);
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6 - i * 0.55, 8.5),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.position.set((i - 1) * 1.15, 3.4, (i - 1) * 0.5);
    m.rotation.z = 0.42; m.rotation.y = 0.5 + i * 0.22;
    grupShaft.add(m);
  }
  // debu di dalam shaft: lebih terang, melayang pelan
  const N = 130, arr = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    arr[i * 3] = (Math.sin(i * 91.7) * 100 % 1) * 3.4;
    arr[i * 3 + 1] = Math.abs(Math.sin(i * 47.3) * 100 % 1) * 6.4;
    arr[i * 3 + 2] = (Math.sin(i * 63.1) * 100 % 1) * 2.4;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const titik = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffe9c4,
    size: 0.055, transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending }));
  titik.name = 'debuShaft';
  grupShaft.add(titik);
}
scene.add(grupShaft);
let narasiTerakhir = -1;

function ukuranVideo() {
  const r = naskah ? naskah.rasio : '9:16', res = +(naskah ? naskah.resolusi : 720) || 720;
  if (r === '16:9') return [Math.round(res * 16 / 9 / 2) * 2, res];
  if (r === '1:1') return [res, res];
  return [res, Math.round(res * 16 / 9 / 2) * 2];
}
function aturUkuran() {
  const [w, h] = ukuranVideo();
  renderer.setSize(w, h, false);
  layar.width = w; layar.height = h;
  camera.aspect = w / h; camera.updateProjectionMatrix();
}

// ---------- muat naskah ----------
async function terapkanNaskah(obj, dariEditor) {
  naskah = normalisasi(obj);
  totalDurasi = naskah.adegan.reduce((s, a) => s + a.durasi, 0);
  adeganMulai = []; let acc = 0;
  for (const a of naskah.adegan) { adeganMulai.push(acc); acc += a.durasi; }
  resetFisik();
  if (!dariEditor) $('editor').value = JSON.stringify(naskah, null, 2);
  sinkronPanel();
  await bangunDunia();
  tSekarang = 0; narasiTerakhir = -1;
  gambarFrame(0);
  $('infoNaskah').textContent = `${naskah.adegan.length} adegan • ${totalDurasi.toFixed(0)} detik • ${naskah.pemeran.length} pemeran`;
  if (window.Interaksi && window.Interaksi.periksa) {
    try {
      const laporan = window.Interaksi.periksa(naskah, {
        penghalang: p => window.Fisik ? window.Fisik.daftarColliderLingkungan(naskah, p) : [],
        cariJalur: window.Fisik ? window.Fisik.cariJalur : null });
      const hitung = t => laporan.filter(l => l.tingkat === t).length;
      const el = $('infoInspector');
      if (el) el.textContent = `Inspector: ${hitung('Error')} error • ${hitung('Warning')} warning • ${hitung('Suggestion')} saran` +
        (laporan.length ? ' — ' + laporan.slice(0, 3).map(l => l.pesan).join('; ') : ' — bersih');
    } catch (e) { /* inspector tidak boleh menggagalkan naskah */ }
  }
  bangunDirector();
  elSegarkanPanel(); elMuatCacheDialog();
  status('Naskah siap. Tekan Putar untuk pratinjau, atau Render MP4.' +
    ((naskah._peringatanSchema || []).length
      ? ' ⚠ ' + naskah._peringatanSchema[0] : ''));
}
function normalisasi(o) {
  if (!o || typeof o !== 'object') throw new Error('Naskah harus objek JSON');
  if (window.Fisik) {
    const skema = window.Fisik.validasiSchema(o);
    if (!skema.sah) throw new Error('Schema naskah: ' + skema.error.join('; '));
    if (skema.warning.length) console.warn('Naskah:', skema.warning.join('; '));
    o._peringatanSchema = skema.warning;
  }
  const n = Object.assign({
    judul: 'Tanpa Judul', rasio: '9:16', resolusi: 720, fps: 30,
    panggung: 'pos-ronda', waktu: 'malam', cuaca: 'cerah', gayaKarakter: 'blok',
    musik: { jenis: 'ceria', volume: 0.5 }, figuran: true, pemeran: [], adegan: [],
  }, o);
  if (!n.adegan.length) n.adegan = [{ durasi: 5, kamera: { preset: 'lebar', gerakan: 'dolly-maju' }, aksi: [], dialog: [], narasi: '', subtitle: n.judul }];
  n.adegan = n.adegan.map(a => Object.assign({ durasi: 4, kamera: {}, aksi: [], dialog: [], narasi: '', subtitle: '' }, a));
  n.adegan.forEach(a => { a.kamera = Object.assign({ preset: 'mata', gerakan: 'diam' }, a.kamera); a.durasi = Math.max(0.5, +a.durasi || 4); });
  return n;
}
// Suasana efektif adegan i: field panggung/waktu/cuaca/musik/figuran di
// adegan menimpa bawaan naskah dan BERLANJUT ke adegan berikutnya sampai
// diganti lagi (seperti postur/ekspresi). Naskah lama tanpa field ini
// tetap satu panggung seperti dulu.
function suasanaAdegan(i) {
  const s = { panggung: naskah.panggung, waktu: naskah.waktu, cuaca: naskah.cuaca,
    musik: naskah.musik, figuran: naskah.figuran !== false, mood: naskah.mood || 'otomatis' };
  for (let j = 0; j <= i && j < naskah.adegan.length; j++) {
    const a = naskah.adegan[j];
    if (a.panggung) s.panggung = a.panggung;
    if (a.waktu) s.waktu = a.waktu;
    if (a.cuaca) s.cuaca = a.cuaca;
    if (a.musik) s.musik = a.musik;
    if (a.figuran !== undefined) s.figuran = a.figuran !== false;
    if (a.mood) s.mood = a.mood;
  }
  return s;
}
async function bangunDunia() {
  for (const pg of panggungSemua.values()) pg.dispose();
  panggungSemua.clear(); panggung = null; kunciAktif = '';
  for (const p of pemeran.values()) scene.remove(p.karakter.grup);
  pemeran.clear();
  for (const e of efekSemua.values()) e.dispose();
  efekSemua.clear(); efekCuaca = null;
  aturUkuran();
  // bangun semua varian panggung yang dipakai naskah (biasanya satu;
  // naskah panjang bisa pindah lokasi antar adegan)
  const varian = new Map(), cuacaDipakai = new Set();
  for (let i = 0; i < naskah.adegan.length; i++) {
    const s = suasanaAdegan(i);
    varian.set(s.panggung + '|' + (s.figuran ? 1 : 0), s);
    if (s.cuaca === 'hujan' || s.cuaca === 'salju') cuacaDipakai.add(s.cuaca);
  }
  for (const [kunci, s] of varian) {
    const pg = Panggung.bangun(scene, s.panggung,
      { waktu: s.waktu, basePath: 'models/packs/', figuran: s.figuran });
    pg.grup.visible = false;
    panggungSemua.set(kunci, pg);
  }
  for (const c of cuacaDipakai) {
    try {
      const mod = await import('./modul/effects/' + c + '.js');
      const Kelas = mod.Hujan || mod.Salju;
      const e = new Kelas(scene, {});
      aturEfekTerlihat(e, false);
      efekSemua.set(c, e);
    } catch (err) { console.warn('efek cuaca gagal', err); }
  }
  terapkanBayangan();
  // pemeran
  const warnaStick = [0xe94f64, 0x2ea36b, 0x3a7bd5, 0xffb02e, 0x9b59b6, 0xe67e22];
  for (let i = 0; i < naskah.pemeran.length; i++) {
    const def = naskah.pemeran[i];
    let karakter;
    const gayaPemeran = def.gaya || naskah.gayaKarakter;
    if (gayaPemeran === '2d' && window.Karakter2D) {
      // Hybrid 2D modular: aset SVG per bagian, rig prosedural,
      // directional/billboard di dunia 3D yang sama.
      const presetDariSkin = { 'mas-ojol': 'ojol-2d', 'pak-rt': 'pak-rt-2d',
        'ibu-kerudung': 'ibu-kampung-2d', 'ibu-daster': 'ibu-kampung-2d',
        'kakek-sarung': 'kakek-kampung-2d', 'bapak-ronda': 'bapak-ronda-2d',
        'anak-sd': 'anak-kampung-2d', 'anak-smp': 'pemuda-kuning' };
      const data2d = def.karakter2dData || def.karakter2d ||
        presetDariSkin[def.skin] || 'anak_sekolah';
      karakter = await window.Karakter2D.muat(data2d, {
        tinggi: def.tinggi || 2.6, mode: def.mode2d || 'directional' });
      if (karakter.setKamera) karakter.setKamera(camera);
    } else if (gayaPemeran === 'stickman') {
      karakter = Stickman.buatKarakterStickman({ warna: warnaStick[i % warnaStick.length], celana: 0x2c3e50 });
    } else {
      karakter = await Blokman.muat(def.skin || 'pak-rt', { tinggi: 2.6, basePath: 'models/skins/' });
    }
    karakter.grup.position.set(def.posisi ? def.posisi[0] : 0, def.y || 0, def.posisi ? def.posisi[1] : 0);
    karakter.grup.rotation.y = (def.hadap || 0) * Math.PI / 180;
    scene.add(karakter.grup);
    pemeran.set(def.id, { def, karakter, awal: karakter.grup.position.clone(), hadapAwal: karakter.grup.rotation.y });
  }
  await Promise.all([...panggungSemua.values()].map(pg => pg.siap.catch(() => {})));
  aktifkanSuasana(0);
}
function aturEfekTerlihat(e, terlihat) {
  if (e.garis) e.garis.visible = terlihat;
  if (e.ciprat) e.ciprat.forEach(m => m.visible = terlihat);
  if (e.butir) e.butir.visible = terlihat;
  if (e.titik) e.titik.visible = terlihat;
}
// Pindah panggung/waktu/cuaca mengikuti adegan yang sedang tampil.
function aktifkanSuasana(i) {
  const s = suasanaAdegan(i);
  const kunci = s.panggung + '|' + (s.figuran ? 1 : 0) + '|' + s.waktu + '|' + s.cuaca;
  if (kunci === kunciAktif && panggung) return;
  kunciAktif = kunci;
  for (const [k, pg] of panggungSemua) pg.grup.visible = (k === s.panggung + '|' + (s.figuran ? 1 : 0));
  panggung = panggungSemua.get(s.panggung + '|' + (s.figuran ? 1 : 0));
  if (panggung) panggung.setWaktu(s.waktu);
  efekCuaca = efekSemua.get(s.cuaca) || null;
  for (const [c, e] of efekSemua) aturEfekTerlihat(e, c === s.cuaca);
}
function terapkanBayangan() {
  const v = +$('bayangan').value;
  renderer.shadowMap.enabled = v > 0;
  scene.traverse(o => {
    if (o.isDirectionalLight && o.castShadow !== undefined) {
      o.castShadow = v > 0;
      if (v > 0 && o.shadow.mapSize.x !== v) {
        o.shadow.mapSize.set(v, v);
        if (o.shadow.map) { o.shadow.map.dispose(); o.shadow.map = null; }
      }
    }
    if (o.material) o.material.needsUpdate = true;
  });
}


// ---------- pathfinding: jalur aman untuk perintah ke:[x,z] ----------
// Jalur dihitung sekali per (panggung,dari,ke) lalu posisi adalah fungsi
// jarak busur sepanjang polyline -> tetap deterministik untuk seek/render,
// tapi karakter memutar penghalang, bukan garis lurus menembus tembok.
const cacheJalur = new Map();
let statusJalurTerakhir = {};   // id -> {status, tujuan, jalur} untuk debug
function jalurAman(dari, tujuan, idxAdegan) {
  const F = window.Fisik;
  if (!F || !fisikAktif())
    return { status: 'ok', jalur: [{ x: dari.x, z: dari.z }, { x: tujuan.x, z: tujuan.z }],
      panjang: Math.hypot(tujuan.x - dari.x, tujuan.z - dari.z) };
  const panggungNama = suasanaAdegan(idxAdegan).panggung;
  const kunci = [panggungNama, dari.x.toFixed(2), dari.z.toFixed(2),
    tujuan.x.toFixed(2), tujuan.z.toFixed(2)].join('|');
  if (!cacheJalur.has(kunci)) {
    const collider = F.daftarColliderLingkungan(naskah, panggungNama);
    cacheJalur.set(kunci, F.cariJalur(
      { x: dari.x, z: dari.z }, { x: tujuan.x, z: tujuan.z }, collider));
  }
  return cacheJalur.get(kunci);
}
// Posisi + hadap pada progres 0..1 sepanjang jalur (kecepatan busur
// mengikuti kurva gerak; hadap mengikuti segmen, terpisah dari badan).
function posisiSepanjangJalur(hasilJalur, dari, tujuan, prog) {
  const F = window.Fisik;
  if (!F || !hasilJalur.jalur.length)
    return { pos: dari.clone().lerp(tujuan, prog), hadap: null };
  const s = kurvaGerak(prog) * hasilJalur.panjang;
  const titik = F.posisiDiJalur(hasilJalur.jalur, s);
  const pos = new THREE.Vector3(titik.x,
    dari.y + (tujuan.y - dari.y) * prog, titik.z);
  return { pos, hadap: titik.hadap };
}

// ---------- timeline: keadaan pada waktu t ----------
function adeganPada(t) {
  let i = adeganMulai.length - 1;
  while (i > 0 && t < adeganMulai[i]) i--;
  return { i, a: naskah.adegan[i], lokal: jepit((t - adeganMulai[i]) / naskah.adegan[i].durasi, 0, 1) };
}
// Keadaan pemeran pada waktu t = akumulasi semua aksi sampai t.
// Postur & ekspresi BERLANJUT antar adegan sampai diganti; gesture sekali
// jalan aktif selama durasinya; beberapa aksi per pemeran per adegan
// diurutkan pakai field "mulai" (detik relatif awal adegan).
function posisiPemeran(id, t) {
  const p = pemeran.get(id); if (!p) return null;
  const G = window.Gesture;
  let pos = p.awal.clone(), hadap = p.hadapAwal;
  let postur = 'berdiri', ekspresi = 'netral', ekspresiIntensitas = 1, lirikan = null, aksen = undefined;
  let properti = undefined;
  let anim = 'idle', animAdegan = -1;
  let gestureTahan = null, gestureAktif = null, bergerak = false, lihat = null, interaksi = null, maksudAktif = null;
  for (let i = 0; i < naskah.adegan.length; i++) {
    const a = naskah.adegan[i], mulaiAdegan = adeganMulai[i];
    if (t < mulaiAdegan) break;
    const aksiSaya = a.aksi.filter(x => x.pemeran === id)
      .slice().sort((x, y) => (x.mulai || 0) - (y.mulai || 0));
    for (const aksi of aksiSaya) {
      const mulai = mulaiAdegan + (aksi.mulai || 0);
      if (t < mulai) break;
      if (aksi.posisi) {
        const tujuanPos = new THREE.Vector3(aksi.posisi[0],
          aksi.y !== undefined ? aksi.y : 0, aksi.posisi[1]);
        // Pindah seketika HANYA saat cut ke lokasi baru (awal adegan +
        // panggung berganti) — seperti film. Di lokasi yang sama,
        // "posisi" berarti jalan ke sana, tidak teleport di depan kamera.
        const cutLokasi = (aksi.mulai || 0) === 0 &&
          (i === 0 || suasanaAdegan(i).panggung !== suasanaAdegan(i - 1).panggung);
        if (cutLokasi) {
          pos = tujuanPos;
          if (aksi.hadap !== undefined) hadap = aksi.hadap * Math.PI / 180;
        } else {
          const dari = pos.clone();
          const hasilJalur = jalurAman(dari, tujuanPos, i);
          statusJalurTerakhir[id] = { ...hasilJalur, tujuan: tujuanPos };
          const jarak = hasilJalur.panjang;
          const durJalan = Math.max(0.6, aksi.durasi || jarak / 1.55);
          const prog = jepit((t - mulai) / durJalan, 0, 1);
          const diJalur = posisiSepanjangJalur(hasilJalur, dari, tujuanPos, prog);
          pos = diJalur.pos;
          if (prog < 1 && jarak > 0.05) {
            hadap = diJalur.hadap;
            anim = 'jalan'; animAdegan = i; bergerak = true; postur = 'berdiri';
          } else if (aksi.hadap !== undefined) hadap = aksi.hadap * Math.PI / 180;
        }
      }
      if (aksi.ke) {
        if (aksi.ekspresi) { ekspresi = aksi.ekspresi; if (aksi.aksen === undefined) aksen = undefined; }
        if (aksi.ekspresiIntensitas !== undefined) ekspresiIntensitas = aksi.ekspresiIntensitas;
        if (aksi.aksen !== undefined) aksen = aksi.aksen;
        if (aksi.properti !== undefined) properti = aksi.properti;
        const tujuan = new THREE.Vector3(aksi.ke[0], aksi.y !== undefined ? aksi.y : pos.y, aksi.ke[1]);
        const dari = pos.clone();
        // smart pathfinding: rute aman memutar penghalang/pintu; tujuan
        // tak terjangkau -> berhenti di titik bebas terdekat (unreachable)
        const hasilJalur = jalurAman(dari, tujuan, i);
        statusJalurTerakhir[id] = { ...hasilJalur, tujuan };
        // tempo normal: tanpa durasi eksplisit, kecepatan jalan manusia
        // ~1.55 satuan/detik (lari ~3.4) sepanjang JALUR, bukan garis lurus
        const segDur = Math.max(0.4, aksi.durasi ||
          hasilJalur.panjang / (aksi.animasi === 'lari' || aksi.animasi === 'berlari-panik' ? 3.4 : 1.55));
        const prog = jepit((t - mulai) / segDur, 0, 1);
        const diJalur = posisiSepanjangJalur(hasilJalur, dari, tujuan, prog);
        pos = diJalur.pos;
        postur = 'berdiri'; gestureTahan = null;
        if (prog < 1 && hasilJalur.panjang > 0.05) {
          hadap = diJalur.hadap;
          // animasi gerak khusus: naik motor/sepeda/gerobak/mengendap/panik
          const gerakKhusus = { 'naik-motor': 'idle', 'bersepeda': 'idle',
            'mendorong-gerobak': 'jalan', 'mengendap': 'jalan', 'berlari-panik': 'lari' };
          if (gerakKhusus[aksi.animasi]) {
            gestureTahan = aksi.animasi; anim = gerakKhusus[aksi.animasi];
          } else anim = aksi.animasi === 'lari' ? 'lari' : 'jalan';
          animAdegan = i; bergerak = true;
        } else { if (animAdegan === i) anim = 'idle'; bergerak = false; }
        if (aksi.interaksi && prog >= 1) interaksi = aksi.interaksi;
        continue;
      }
      if (aksi.interaksi) {
        interaksi = aksi.interaksi;
        const kor = window.Fisik && window.Fisik.koreksiInteraksi(aksi.interaksi, pos);
        if (kor) {
          if (kor.pos) pos = new THREE.Vector3(kor.pos.x, kor.pos.y, kor.pos.z);
          if (kor.postur) postur = kor.postur;
          if (kor.hadap !== undefined && kor.hadap !== null) hadap = kor.hadap * Math.PI / 180;
          if (kor.properti !== undefined) properti = kor.properti;
          if (!kor.pos && postur !== 'duduk' && window.Fisik)
            pos.y = window.Fisik.tinggiTanah(pos.x, pos.z,
              window.Fisik.permukaanDariNaskah(naskah));
        }
      }
      if (aksi.postur) { postur = aksi.postur;
        if (postur === 'berdiri' && window.Fisik)
          pos.y = window.Fisik.tinggiTanah(pos.x, pos.z,
            window.Fisik.permukaanDariNaskah(naskah)); }
      if (aksi.ekspresi) {
        ekspresi = aksi.ekspresi;
        if (aksi.aksen === undefined) aksen = undefined; // kembali otomatis
      }
      if (aksi.ekspresiIntensitas !== undefined) ekspresiIntensitas = aksi.ekspresiIntensitas;
      if (aksi.lirikan !== undefined) lirikan = aksi.lirikan;
      if (aksi.lihat !== undefined) lihat = aksi.lihat; // id pemeran | [x,z] | [x,y,z] | null
      if (aksi.aksen !== undefined) aksen = aksi.aksen;
      if (aksi.properti !== undefined) properti = aksi.properti;
      if (aksi.hadap !== undefined) hadap = aksi.hadap * Math.PI / 180;
      if (aksi.y !== undefined) pos.y = aksi.y;
      const namaAnim = aksi.animasi;
      if (namaAnim) {
        if (G && G.POSTUR.includes(namaAnim)) postur = namaAnim;
        else if (G && G.TAHAN.includes(namaAnim)) gestureTahan = namaAnim;
        else if (G && G.GESTURE[namaAnim]) {
          gestureAktif = { nama: namaAnim, mulai, durasi: aksi.durasi || G.GESTURE[namaAnim] };
        } else { anim = namaAnim; animAdegan = i; }
      }
      if (aksi.gesture !== undefined) {
        if (!aksi.gesture) { gestureAktif = null; gestureTahan = null; }
        else if (G && G.TAHAN.includes(aksi.gesture)) gestureTahan = aksi.gesture;
        else gestureAktif = { nama: aksi.gesture, mulai,
          durasi: aksi.durasi || (G && G.GESTURE[aksi.gesture]) || 2 };
      }
      if (aksi.maksud !== undefined) {
        maksudAktif = aksi.maksud
          ? { ...(typeof aksi.maksud === 'string' ? { maksud: aksi.maksud } : aksi.maksud),
              mulai, durasi: aksi.durasi }
          : null;
      }
      if (aksi.target && pemeran.get(aksi.target)) {
        const tp = posisiPemeranDasar(aksi.target, t);
        if (tp) hadap = Math.atan2(tp.x - pos.x, tp.z - pos.z);
      }
    }
  }
  if (animAdegan >= 0 && adeganPada(t).i > animAdegan && anim !== 'idle') anim = 'idle';
  // Anti-blink: pemeran yang baru "tampil" di lokasi yang sama JALAN
  // MASUK dari luar frame; yang hilang di adegan berikut JALAN KELUAR
  // dulu. Hilang/muncul seketika hanya saat cut ganti lokasi.
  {
    const ci = adeganPada(t).i, aKini = naskah.adegan[ci];
    const hadir = j => j < 0 || j >= naskah.adegan.length ||
      !naskah.adegan[j].tampil || naskah.adegan[j].tampil.includes(id);
    const samaPanggung = j => j >= 0 && j < naskah.adegan.length &&
      suasanaAdegan(j).panggung === suasanaAdegan(ci).panggung;
    const tepi = new THREE.Vector3(pos.x >= 0 ? 6.5 : -6.5, 0, 3.5);
    if (!bergerak && ci > 0 && hadir(ci) && !hadir(ci - 1) && samaPanggung(ci - 1)) {
      const durMasuk = Math.min(2.2, aKini.durasi * 0.45);
      const lokalT = t - adeganMulai[ci];
      if (lokalT < durMasuk) {
        const dari = pos.clone().add(tepi), tujuan = pos.clone();
        pos.lerpVectors(dari, tujuan, halus(jepit(lokalT / durMasuk, 0, 1)));
        hadap = Math.atan2(tujuan.x - dari.x, tujuan.z - dari.z);
        anim = 'jalan'; bergerak = true; postur = 'berdiri';
      }
    } else if (!bergerak && hadir(ci) && ci + 1 < naskah.adegan.length &&
        !hadir(ci + 1) && samaPanggung(ci + 1)) {
      const durKeluar = Math.min(2.2, aKini.durasi * 0.45);
      const sisa = adeganMulai[ci] + aKini.durasi - t;
      if (sisa < durKeluar) {
        const dari = pos.clone(), tujuan = pos.clone().add(tepi);
        pos.lerpVectors(dari, tujuan, halus(jepit(1 - sisa / durKeluar, 0, 1)));
        hadap = Math.atan2(tujuan.x - dari.x, tujuan.z - dari.z);
        anim = 'jalan'; bergerak = true; postur = 'berdiri';
      }
    }
  }
  if (bergerak) postur = 'berdiri';
  let gesture = gestureTahan, gestureT = null, gestureDurasi = 0;
  if (gestureAktif && t >= gestureAktif.mulai && t <= gestureAktif.mulai + gestureAktif.durasi) {
    gesture = gestureAktif.nama;
    gestureT = t - gestureAktif.mulai;
    gestureDurasi = gestureAktif.durasi;
  }
  const maksud = maksudAktif && t >= maksudAktif.mulai &&
    (maksudAktif.durasi === undefined || t <= maksudAktif.mulai + maksudAktif.durasi)
    ? maksudAktif : null;
  return { pos, hadap, anim, bergerak, postur, ekspresi, ekspresiIntensitas, lirikan, aksen, properti, gesture, gestureT, gestureDurasi, lihat, interaksi, maksud };
}
// posisi kasar pemeran lain (untuk hadap target) tanpa rekursi gesture
function posisiPemeranDasar(id, t) {
  const p = pemeran.get(id); if (!p) return null;
  let pos = p.awal.clone();
  for (let i = 0; i < naskah.adegan.length; i++) {
    const a = naskah.adegan[i], mulaiAdegan = adeganMulai[i];
    if (t < mulaiAdegan) break;
    for (const aksi of a.aksi) {
      if (aksi.pemeran !== id || (!aksi.ke && !aksi.posisi)) continue;
      const mulai = mulaiAdegan + (aksi.mulai || 0);
      if (t < mulai) continue;
      const tujuan = aksi.ke
        ? new THREE.Vector3(aksi.ke[0], aksi.y !== undefined ? aksi.y : pos.y, aksi.ke[1])
        : new THREE.Vector3(aksi.posisi[0], aksi.y !== undefined ? aksi.y : 0, aksi.posisi[1]);
      const cutLokasi = !aksi.ke && (aksi.mulai || 0) === 0 &&
        (i === 0 || suasanaAdegan(i).panggung !== suasanaAdegan(i - 1).panggung);
      if (cutLokasi) { pos = tujuan; continue; }
      const dari = pos.clone();
      const hasilJalur = jalurAman(dari, tujuan, i);
      const segDur = Math.max(0.4, aksi.durasi ||
        hasilJalur.panjang / (aksi.animasi === 'lari' ? 3.4 : 1.55));
      const prog = jepit((t - mulai) / segDur, 0, 1);
      pos = posisiSepanjangJalur(hasilJalur, dari, tujuan, prog).pos;
    }
  }
  return pos;
}
// Camera director: kamera.shots = daftar shot dalam satu adegan,
// tiap shot {mulai, preset, target, lawan, gerakan, fokus} menimpa
// kamera adegan mulai detiknya. Tanpa shots = satu shot seperti dulu.
function kameraEfektif(a, tLokal) {
  const k = Object.assign({}, a.kamera);
  if (Array.isArray(a.kamera.shots)) {
    for (const sh of a.kamera.shots)
      if (tLokal >= (sh.mulai || 0)) Object.assign(k, sh);
  }
  return k;
}
let fokusInfo = { titik: null, jarak: 8, jarakB: 8, rack: 0 };
function aturKamera(t) {
  const { a, i: idxAdegan, lokal } = adeganPada(t);
  const tLokalAdegan = t - adeganMulai[idxAdegan];
  if (!a._kameraAsli) a._kameraAsli = a.kamera;
  a.kamera = kameraEfektif({ kamera: a._kameraAsli }, tLokalAdegan);
  // Preset film: establishing | medium | two-shot | close-up |
  // over-shoulder | shot-reverse (+ preset lama lebar/mata/dekat/atas).
  const presetFilm = { establishing: 'lebar', wide: 'lebar', medium: 'mata',
    'two-shot': 'mata', 'close-up': 'dekat', closeup: 'dekat',
    'over-shoulder': 'mata', ots: 'mata', 'shot-reverse': 'mata', srs: 'mata',
    'low-angle': 'mata', 'high-angle': 'mata', static: 'mata' };
  let presetMentah = a.kamera.preset || 'mata';
  let gerakanAuto = null;
  if (presetMentah === 'auto' && window.Kamera) {
    const pembicara = new Set((a.dialog || []).map(d => d.pemeran));
    const stAuto = a.kamera.target ? posisiPemeran(a.kamera.target, t) : null;
    const emosional = stAuto && ['sedih','menangis','terharu','takut','kaget']
      .includes(stAuto.ekspresi);
    const pilihan = window.Kamera.pilihShotKonteks({
      jumlahBicara: pembicara.size,
      mendengarkan: !!(a.kamera.lawan && a.dialog && a.dialog.length &&
        a.dialog[0].pemeran !== a.kamera.target),
      emosional, bergerak: !!(stAuto && stAuto.bergerak),
      sendirian: (a.tampil ? a.tampil.length : pemeran.size) <= 1,
      lokasiBaru: idxAdegan === 0 ||
        suasanaAdegan(idxAdegan).panggung !== suasanaAdegan(idxAdegan - 1).panggung,
      dudukBersebelahan: !!(stAuto && stAuto.postur.startsWith('duduk') && a.kamera.lawan),
    });
    presetMentah = pilihan.preset; gerakanAuto = pilihan.gerakan;
    window.__alasanShot = pilihan.alasan;
  }
  const preset = presetFilm[presetMentah] || presetMentah;
  const titik = panggung.kameraTitik[preset] || panggung.kameraTitik.mata;
  const pos = titik.posisi.clone(), target = titik.target.clone();
  camera.fov = titik.fov || 52;
  const st = a.kamera.target ? posisiPemeran(a.kamera.target, t) : null;
  const lawanId = a.kamera.lawan || a.kamera.bahu;
  const lawan = lawanId ? posisiPemeran(lawanId, t) : null;
  if (st && a.kamera.gerakan !== 'follow' && (preset === 'dekat' || preset === 'mata')) {
    const tinggiKepala = st.pos.y + (st.postur.startsWith('duduk') ? 1.95 : 2.3);
    if (lawan) {
      // Sumbu percakapan A->B. Kamera SELALU di sisi yang sama dari
      // sumbu (aturan 180 derajat): shot-reverse-shot tidak melompat
      // sisi, eyeline konsisten. "sisi":"kanan" membalik sisi sumbu
      // untuk seluruh percakapan (tulis sama di semua adegannya).
      const sumbu = lawan.pos.clone().sub(st.pos); sumbu.y = 0;
      const jarakAB = Math.max(0.6, sumbu.length()); sumbu.normalize();
      const tegak = new THREE.Vector3(-sumbu.z, 0, sumbu.x)
        .multiplyScalar(a.kamera.sisi === 'kanan' ? -1 : 1);
      if (presetMentah === 'two-shot') {
        // dua orang dalam satu frame, kamera menyamping: kedalaman
        // foreground/background, subjek tidak di tengah persis
        const tengah = st.pos.clone().add(lawan.pos).multiplyScalar(0.5);
        const jauh = Math.max(6.2, jarakAB * 1.5);
        target.set(tengah.x, tengah.y + 1.85, tengah.z);
        pos.copy(target).addScaledVector(tegak, jauh).addScaledVector(sumbu, -jauh * 0.18);
        pos.y = target.y + 0.55;
      } else if (presetMentah === 'over-shoulder' || presetMentah === 'ots') {
        // dari belakang bahu lawan: bahu lawan jadi foreground,
        // wajah target di sepertiga frame
        target.set(st.pos.x, tinggiKepala - 0.3, st.pos.z);
        pos.copy(lawan.pos).addScaledVector(sumbu, -2.9).addScaledVector(tegak, 2.05);
        camera.fov = 58;
        pos.y = tinggiKepala + 0.25;
      } else {
        // medium / close-up / shot-reverse: di depan subjek, miring
        // mengikuti sumbu, headroom wajar (aim di bawah mata)
        const jauh = preset === 'dekat' ? 4.6 : 6.3;
        target.set(st.pos.x, tinggiKepala - 0.32, st.pos.z);
        pos.copy(st.pos).addScaledVector(sumbu, jauh * 0.58)
          .addScaledVector(tegak, jauh * 0.72);
        pos.y = tinggiKepala + 0.3;
      }
    } else {
      const jauh = preset === 'dekat' ? 4.9 : 7.2;
      const arahHadap = new THREE.Vector3(Math.sin(st.hadap), 0, Math.cos(st.hadap));
      const samping = new THREE.Vector3(arahHadap.z, 0, -arahHadap.x);
      target.set(st.pos.x, tinggiKepala - 0.32, st.pos.z);
      pos.copy(target).addScaledVector(arahHadap, jauh)
        .addScaledVector(samping, jauh * 0.3);
      pos.y = tinggiKepala + 0.3;
    }
    if (presetMentah === 'low-angle') {
      // kamera rendah menghadap ke atas: karakter dominan/mengintimidasi
      const mundur = pos.clone().sub(target); mundur.y = 0; mundur.normalize();
      pos.addScaledVector(mundur, 1.6);
      pos.y = st.pos.y + 0.95; camera.fov = 58;
      target.y = tinggiKepala - 0.1;
    } else if (presetMentah === 'high-angle') {
      pos.y = tinggiKepala + 3.4; camera.fov = 50;
    }
    // rule of thirds: geser titik aim menyamping supaya subjek duduk
    // di sepertiga frame, bukan selalu persis di tengah
    const arahPandang = target.clone().sub(pos).normalize();
    const sampingKamera = new THREE.Vector3()
      .crossVectors(arahPandang, new THREE.Vector3(0, 1, 0)).normalize();
    target.addScaledVector(sampingKamera, preset === 'dekat' ? -0.42 : -0.6);
  }
  if ((presetMentah === 'wide' || presetMentah === 'establishing') && st) {
    // wide: lokasi & kesendirian — subjek kecil di ruang yang luas
    target.set(st.pos.x, st.pos.y + 1.6, st.pos.z);
    pos.set(st.pos.x + 7.5, st.pos.y + 3.2, st.pos.z + 10.5);
    camera.fov = 55;
  }
  // Gerakan kamera bermotivasi & kecil; bawaan diam seperti film drama.
  const kec = +$('kecKamera').value, g = kurvaGerak(jepit(lokal * kec, 0, 1));
  window.__rackFokus = 0;
  const arah = target.clone().sub(pos).normalize();
  const samping = new THREE.Vector3().crossVectors(arah, new THREE.Vector3(0, 1, 0)).normalize();
  switch (a.kamera.gerakan || gerakanAuto) {
    case 'dolly-maju': pos.addScaledVector(arah, g * pos.distanceTo(target) * 0.22); break;
    case 'dolly-mundur': pos.addScaledVector(arah, -g * 2.4); break;
    case 'pan-kiri': target.addScaledVector(samping, -g * 2.2); break;
    case 'pan-kanan': target.addScaledVector(samping, g * 2.2); break;
    case 'zoom-in': camera.fov = lerp(camera.fov, camera.fov * 0.8, g); break;
    case 'zoom-out': camera.fov = lerp(camera.fov, camera.fov * 1.16, g); break;
    case 'follow': {
      if (st) { target.copy(st.pos).y = 1.7; pos.lerp(new THREE.Vector3(st.pos.x + 4.2, 2.7, st.pos.z + 6.2), 0.85); }
      break;
    }
    case 'tilt-naik': target.y += g * 1.1; break;
    case 'tilt-turun': target.y -= g * 1.1; break;
    case 'rack-focus': window.__rackFokus = g; break;
    case 'handheld': break; // ditambah halus di bawah
    case 'push-in': pos.addScaledVector(arah, g * pos.distanceTo(target) * 0.14); break;
    case 'pull-out': pos.addScaledVector(arah, -g * 1.8); break;
    default: break; // diam: shot statis, tanpa guncangan
  }
  // Smart camera: obstacle-aware + face-aware + composition evaluator.
  // Manual override sutradara: kamera.bebas=true melewati koreksi.
  window.__debugKamera = null;
  if (window.Kamera && window.Fisik && st && !a.kamera.bebas && nilaiPengaturan('autoKamera', true) !== false) {
    const colliderKamera = nilaiPengaturan('hindariPenghalang', true) === false ? []
      : window.Fisik.daftarColliderLingkungan(
        naskah, suasanaAdegan(idxAdegan).panggung);
    const butuhWajah = nilaiPengaturan('prioritasWajah', true) !== false &&
      (preset === 'dekat' || presetMentah === 'close-up' ||
      presetMentah === 'medium' || presetMentah === 'shot-reverse' ||
      presetMentah === 'over-shoulder' || presetMentah === 'ots');
    let sumbuKamera = null;
    if (lawan) {
      const sb = lawan.pos.clone().sub(st.pos); sb.y = 0;
      if (sb.length() > 0.1) { sb.normalize(); sumbuKamera = { x: sb.x, z: sb.z }; }
    }
    const hasilKoreksi = window.Kamera.koreksiKamera(
      { x: pos.x, y: pos.y, z: pos.z }, { x: target.x, y: target.y, z: target.z },
      { x: st.pos.x, y: st.pos.y, z: st.pos.z, hadap: st.hadap },
      colliderKamera,
      { butuhWajah, fov: camera.fov,
        rasioIdeal: preset === 'dekat' ? 0.9 : presetMentah === 'wide' ||
          presetMentah === 'establishing' ? 0.3 : 0.55,
        sumbu: sumbuKamera, sisi: a.kamera.sisi === 'kanan' ? -1 : 1 });
    if (hasilKoreksi.dikoreksi)
      pos.set(hasilKoreksi.pos.x, hasilKoreksi.pos.y, hasilKoreksi.pos.z);
    window.__debugKamera = { ...hasilKoreksi,
      pos: { x: pos.x, y: pos.y, z: pos.z },
      target: { x: target.x, y: target.y, z: target.z },
      preset: presetMentah, alasanShot: window.__alasanShot || null };
  }
  // Subtle handheld: seperti dipegang operator, sangat kecil.
  // Preset static = kamera benar-benar diam (adegan sedih/tegang).
  const hh = presetMentah === 'static' ? 0
    : cine('cineHandheld', 0.25) * cine('cineTotal', 1) *
      (a.kamera.gerakan === 'handheld' ? 2.2 : 1);
  if (hh > 0.01) {
    pos.x += (Math.sin(t * 1.35) + Math.sin(t * 2.7 + 1.3) * 0.5) * 0.011 * hh;
    pos.y += (Math.sin(t * 1.7 + 0.6) + Math.sin(t * 3.1) * 0.4) * 0.008 * hh;
    target.x += Math.sin(t * 1.15 + 2) * 0.02 * hh;
    target.y += Math.sin(t * 1.5 + 4) * 0.014 * hh;
  }
  camera.position.copy(pos); camera.lookAt(target); camera.updateProjectionMatrix();
  // Focus target untuk DOF/rack focus: kamera.fokus = id pemeran |
  // [x,z] | angka jarak. Bawaan fokus ke target shot.
  const titikFokus = (f) => {
    if (f == null) return target.clone();
    if (typeof f === 'number') return pos.clone().addScaledVector(arah, f);
    if (Array.isArray(f)) return new THREE.Vector3(f[0], f.length > 2 ? f[1] : 1.8, f[f.length - 1]);
    const fp = posisiPemeran(f, t);
    return fp ? fp.pos.clone().add(new THREE.Vector3(0, 2.1, 0)) : target.clone();
  };
  const fokusA = titikFokus(a.kamera.fokusDari !== undefined ? a.kamera.fokusDari
    : (a.kamera.target || null));
  const fokusB = titikFokus(a.kamera.fokus !== undefined ? a.kamera.fokus
    : (a.kamera.target || null));
  let rack = 0;
  if (a.kamera.gerakan === 'rack-focus') {
    const mulaiR = a.kamera.fokusMulai || 0, durR = a.kamera.fokusDurasi || a.durasi;
    rack = kurvaGerak(jepit((tLokalAdegan - mulaiR) / Math.max(0.2, durR), 0, 1));
  }
  fokusInfo = { titik: fokusA.clone().lerp(fokusB, rack),
    jarak: pos.distanceTo(fokusA), jarakB: pos.distanceTo(fokusB), rack };
}
let kanvasPrev = null, polaGrain = null, polaGrainIsi = null;
let renderRingan = false; // preset render Cepat: lewati grain + motion blur
// Post-processing WebGL: DOF berdasarkan kedalaman sungguhan (depth
// texture), fokus ke focus target, foreground & background blur,
// subjek tajam. Sekalian color grading warm highlights / cool shadows
// + vignette tipis di shader yang sama (satu pass, ringan).
let rtPost = null, scenePost = null, kameraPost = null, matPost = null;
function siapkanPost(w, h) {
  if (rtPost && rtPost.width === w && rtPost.height === h) return;
  if (rtPost) { rtPost.dispose(); if (rtPost.depthTexture) rtPost.depthTexture.dispose(); }
  const depthTexture = new THREE.DepthTexture(w, h);
  rtPost = new THREE.WebGLRenderTarget(w, h, { depthTexture, depthBuffer: true });
  if (!matPost) {
    matPost = new THREE.ShaderMaterial({
      uniforms: { tWarna: { value: null }, tKedalaman: { value: null },
        fokusJarak: { value: 8 }, dofKuat: { value: 0.25 },
        dekat: { value: 0.1 }, jauh: { value: 300 },
        hangat: { value: 0.5 }, dingin: { value: 0.5 },
        resolusi: { value: new THREE.Vector2(w, h) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tWarna, tKedalaman;
        uniform float fokusJarak, dofKuat, dekat, jauh, hangat, dingin;
        uniform vec2 resolusi;
        float jarakPandangan(vec2 uv){
          float d = texture2D(tKedalaman, uv).x;
          float viewZ = (dekat * jauh) / ((jauh - dekat) * d - jauh);
          return -viewZ;
        }
        void main(){
          float dist = jarakPandangan(vUv);
          float coc = clamp(abs(dist - fokusJarak) / max(1.6, fokusJarak * 0.42), 0.0, 1.0);
          coc = pow(coc, 1.35) * dofKuat;
          coc = min(coc, 0.85); // maxblur ala BokehPass: jangan berlebihan
          vec2 px = coc * 9.0 / resolusi;
          vec3 col = texture2D(tWarna, vUv).rgb * 0.24;
          col += texture2D(tWarna, vUv + vec2( px.x, 0.0)).rgb * 0.095;
          col += texture2D(tWarna, vUv - vec2( px.x, 0.0)).rgb * 0.095;
          col += texture2D(tWarna, vUv + vec2(0.0,  px.y)).rgb * 0.095;
          col += texture2D(tWarna, vUv - vec2(0.0,  px.y)).rgb * 0.095;
          col += texture2D(tWarna, vUv + px * 0.72).rgb * 0.095;
          col += texture2D(tWarna, vUv - px * 0.72).rgb * 0.095;
          col += texture2D(tWarna, vUv + vec2(px.x, -px.y) * 0.72).rgb * 0.095;
          col += texture2D(tWarna, vUv + vec2(-px.x, px.y) * 0.72).rgb * 0.095;
          // grading: highlight hangat, bayangan dingin, halus
          float lum = dot(col, vec3(0.299, 0.587, 0.114));
          col += vec3(0.055, 0.028, -0.02) * hangat * smoothstep(0.45, 1.0, lum);
          col += vec3(-0.018, 0.004, 0.045) * dingin * (1.0 - smoothstep(0.0, 0.5, lum));
          col = mix(vec3(lum), col, 1.04);
          float vig = smoothstep(1.25, 0.45, length(vUv - 0.5) * 1.6);
          col *= mix(0.86, 1.0, vig);
          gl_FragColor = vec4(col, 1.0);
        }`,
      depthTest: false, depthWrite: false });
    scenePost = new THREE.Scene();
    kameraPost = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    scenePost.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), matPost));
  }
  matPost.uniforms.resolusi.value.set(w, h);
}
const MOOD_GRADE = { // hangat, dingin
  otomatis: null, netral: [0.35, 0.35], hangat: [0.95, 0.25],
  dingin: [0.15, 0.95], sedih: [0.3, 0.85], tegang: [0.55, 0.8],
  pagi: [1.0, 0.3], malam: [0.65, 0.75] };
function kompositCinematic(t, cineTotal) {
  const W = layar.width, H = layar.height;
  const blurGerak = renderRingan ? 0 : cine('cineBlur', 0.12) * cineTotal;
  ctx2d.save();
  ctx2d.globalCompositeOperation = 'source-over';
  ctx2d.globalAlpha = 1; ctx2d.filter = 'none';
  ctx2d.drawImage(glCanvas, 0, 0, W, H);
  // motion blur natural: sisa frame sebelumnya sangat tipis
  if (blurGerak > 0.03 && kanvasPrev && kanvasPrev.width === W) {
    ctx2d.globalAlpha = blurGerak * 0.32;
    ctx2d.drawImage(kanvasPrev, 0, 0);
    ctx2d.globalAlpha = 1;
  }
  // salinan frame sebelumnya hanya bila motion blur benar-benar dipakai
  // (sebelumnya disalin penuh tiap frame walau blur mati)
  if (blurGerak > 0.03 && !renderRingan) {
    if (!kanvasPrev) kanvasPrev = document.createElement('canvas');
    if (kanvasPrev.width !== W || kanvasPrev.height !== H) { kanvasPrev.width = W; kanvasPrev.height = H; }
    kanvasPrev.getContext('2d').drawImage(layar, 0, 0);
  }
  // grading + vignette di shader post (lihat siapkanPost)
  // film grain halus (deterministik mengikuti t agar render stabil)
  const grain = renderRingan ? 0 : cine('cineGrain', 0.18) * cineTotal;
  if (grain > 0.03) {
    if (!polaGrain) {
      polaGrain = document.createElement('canvas'); polaGrain.width = polaGrain.height = 140;
      const gctx = polaGrain.getContext('2d');
      const img = gctx.createImageData(140, 140);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = 110 + Math.random() * 90;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
      }
      gctx.putImageData(img, 0, 0);
    }
    const bingkai = Math.floor(t * 24);
    const ox = (bingkai * 47) % 140, oy = (bingkai * 83) % 140;
    ctx2d.globalAlpha = grain * 0.13;
    ctx2d.globalCompositeOperation = 'overlay';
    // satu fill pola berulang, bukan puluhan drawImage ubin (hasil sama)
    if (!polaGrainIsi) polaGrainIsi = ctx2d.createPattern(polaGrain, 'repeat');
    ctx2d.save();
    ctx2d.translate(-ox, -oy);
    ctx2d.fillStyle = polaGrainIsi;
    ctx2d.fillRect(ox, oy, W, H);
    ctx2d.restore();
    ctx2d.globalAlpha = 1; ctx2d.globalCompositeOperation = 'source-over';
  }
  ctx2d.restore();
}
function gambarFrame(t, dtAnim) {
  if (!naskah || !panggung) return;
  const { i, a } = adeganPada(t);
  aktifkanSuasana(i);
  const tLokalDialog = t - adeganMulai[i];
  const dialogAktif = (a.dialog || []).find(d => d.mulai !== undefined
    ? (tLokalDialog >= d.mulai && tLokalDialog < d.mulai + (d.durasi || 3)) : true);
  // --- pass fisik: kecepatan root, collision swept, pisah antarkarakter,
  // state machine, hadap halus (belok tidak patah) ---
  const F = window.Fisik;
  const permukaan = F ? F.permukaanDariNaskah(naskah) : [];
  const penghalang = F ? F.daftarColliderLingkungan(naskah, suasanaAdegan(i).panggung) : [];
  const keadaanSemua = new Map();
  for (const [id, p] of pemeran) {
    p.karakter.grup.visible = !a.tampil || a.tampil.includes(id);
    if (!p.karakter.grup.visible) continue;
    const st = posisiPemeran(id, t);
    const fs = stateFisik(id);
    const tDepan = Math.min(totalDurasi, t + 0.06);
    const posDepan = posisiPemeranDasar(id, tDepan);
    let kecepatan = 0;
    if (posDepan && tDepan > t)
      kecepatan = Math.hypot(posDepan.x - st.pos.x, posDepan.z - st.pos.z) / (tDepan - t);
    if (st.bergerak && kecepatan < 0.05) kecepatan = st.anim === 'lari' ? 3.4 : 1.55;
    const berurutan = fs.tSbl !== null && t >= fs.tSbl && t - fs.tSbl <= 0.12;
    if (berurutan && fs.posSbl) {
      const d = Math.hypot(st.pos.x - fs.posSbl.x, st.pos.z - fs.posSbl.z);
      if (d < 1.2) fs.jarakTempuh += d;
    } else if (fs.tSbl !== null && t < fs.tSbl) { fs.jarakTempuh = 0; if (fs.mesin) fs.mesin.reset(); }
    if (F && fisikAktif()) {
      const dari = berurutan && fs.posSbl &&
        Math.hypot(st.pos.x - fs.posSbl.x, st.pos.z - fs.posSbl.z) < 1.2
        ? fs.posSbl : st.pos;
      const hasil = F.sweptAABB(dari, st.pos, { x: F.RADIUS_KAPSUL, z: F.RADIUS_KAPSUL }, penghalang);
      st.pos = new THREE.Vector3(hasil.pos.x, st.pos.y, hasil.pos.z);
      st.tabrak = hasil.tabrak;
      st.kontakFisik = hasil.kontak || [];
      st.meluncur = !!hasil.meluncur;
      // deteksi macet + pemulihan: perintah jalan tapi tidak berpindah
      // berarti -> STUCK -> rencanakan ulang jalur dari posisi kini.
      if (!fs.pelacak && F.PelacakMacet) fs.pelacak = new F.PelacakMacet();
      if (fs.pelacak) {
        const tujuanJalur = statusJalurTerakhir[id] && statusJalurTerakhir[id].tujuan;
        const macet = fs.pelacak.update({
          perintahJalan: st.bergerak, pos: { x: st.pos.x, z: st.pos.z },
          tujuan: tujuanJalur ? { x: tujuanJalur.x, z: tujuanJalur.z } : null,
          tabrak: hasil.tabrak, kontak: hasil.kontak, tertahan: hasil.tertahan, dt: berurutan ? Math.max(0.001, t - fs.tSbl) : 0,
        });
        st.statusGerak = macet.status;
        if (macet.status === 'STUCK' && tujuanJalur && F.rencanakanUlang) {
          const ulang = F.rencanakanUlang({ x: st.pos.x, z: st.pos.z },
            { x: tujuanJalur.x, z: tujuanJalur.z }, penghalang);
          if (ulang.status === 'ok' && ulang.jalur.length > 1) {
            // jalur pemulihan menggantikan cache: frame berikut mengikuti
            // rute aman baru, bukan terpin di penghalang yang sama.
            cacheJalur.clear();
            st.statusGerak = 'RECOVERING';
            fs.pelacak.reset && fs.pelacak.reset();
          } else {
            st.statusGerak = 'unreachable';
            st.penyebabMacet = ulang.penyebab || 'tujuan tidak terjangkau';
          }
        }
      }
      if (st.postur === 'berdiri' &&
          st.gesture !== 'lompat' && st.gesture !== 'lompat-kegirangan')
        st.pos.y = F.tinggiTanah(st.pos.x, st.pos.z, permukaan); // ground snap
    }
    // hadap halus: belok dengan laju terbatas, snap saat seek/cut
    if (fs.hadapHalus === null || !berurutan) fs.hadapHalus = st.hadap;
    else {
      let beda = st.hadap - fs.hadapHalus;
      while (beda > Math.PI) beda -= Math.PI * 2;
      while (beda < -Math.PI) beda += Math.PI * 2;
      const maksPutar = 3.4 * Math.max(0.001, t - fs.tSbl);
      fs.hadapHalus += jepit(beda, -maksPutar, maksPutar);
      st.belok = beda / Math.max(0.001, t - fs.tSbl);
    }
    st.hadap = fs.hadapHalus;
    st.kecepatan = kecepatan;
    st.statusJalur = statusJalurTerakhir[id] ? statusJalurTerakhir[id].status : null;
    st.jarakTempuh = fs.jarakTempuh;
    if (fs.mesin) {
      const lompat = st.gesture === 'lompat' || st.gesture === 'lompat-kegirangan';
      st.stateMesin = fs.mesin.update({
        kecepatan, diTanah: !lompat, kecepatanVertikal: lompat ? 1 : 0,
        postur: st.postur, interaksi: st.interaksi && st.interaksi.jenis,
        belok: st.belok || 0,
      }, berurutan ? Math.max(0.001, t - fs.tSbl) : 1 / 30);
    }
    fs.posSbl = st.pos.clone(); fs.tSbl = t;
    if (berurutan) { fs.jejak.push({ x: st.pos.x, y: st.pos.y + 0.05, z: st.pos.z });
      if (fs.jejak.length > 240) fs.jejak.shift(); }
    keadaanSemua.set(id, st);
  }
  if (F && fisikAktif() && keadaanSemua.size > 1) {
    const daftar = [...keadaanSemua.entries()].map(([id, st]) => ({
      id, x: st.pos.x, z: st.pos.z, y: st.pos.y,
      diam: !st.bergerak }));
    for (const h of F.pisahAntarkarakter(daftar, undefined, { penghalang })) {
      const st = keadaanSemua.get(h.id);
      st.pos.x = h.x; st.pos.z = h.z;
    }
  }
  aturKamera(t); // kamera dulu: karakter 2D directional membaca posisi kamera frame ini
  let pemeranPertama = true;
  for (const [id, p] of pemeran) {
    if (!p.karakter.grup.visible) continue;
    const st = keadaanSemua.get(id);
    if (!st) continue;
    p.karakter.grup.position.copy(st.pos);
    p.karakter.grup.rotation.y = st.hadap;
    // Look-at system: aksi.lihat eksplisit, atau pendengar menatap
    // pembicara (sesekali mengalihkan pandangan — imperfection).
    let lihatYaw = null, lihatPitch = 0, lirikanEfektif = st.lirikan;
    const targetLihat = st.lihat !== null && st.lihat !== undefined ? st.lihat
      : (dialogAktif && dialogAktif.pemeran !== id &&
         Math.sin(t * 0.45 + id.length * 2.7) > -0.55 ? dialogAktif.pemeran : null);
    if (targetLihat !== null && targetLihat !== undefined && !st.bergerak) {
      const tp = Array.isArray(targetLihat)
        ? new THREE.Vector3(targetLihat[0],
            targetLihat.length > 2 ? targetLihat[1] : 1.9,
            targetLihat[targetLihat.length - 1])
        : (() => { const q = posisiPemeranDasar(targetLihat, t);
            return q ? q.clone().add(new THREE.Vector3(0, 2.05, 0)) : null; })();
      if (tp) {
        let yaw = Math.atan2(tp.x - st.pos.x, tp.z - st.pos.z) - st.hadap;
        while (yaw > Math.PI) yaw -= Math.PI * 2;
        while (yaw < -Math.PI) yaw += Math.PI * 2;
        lihatYaw = jepit(yaw, -1.15, 1.15);
        const jarakH = Math.hypot(tp.x - st.pos.x, tp.z - st.pos.z);
        lihatPitch = jepit(Math.atan2(2.15 - tp.y, Math.max(0.6, jarakH)), -0.5, 0.6);
        // mata bergerak lebih dulu & lebih jauh dari kepala
        if (!lirikanEfektif)
          lirikanEfektif = [jepit(lihatYaw * 1.5, -1, 1), jepit(lihatPitch * 1.6, -1, 1)];
      }
    }
    const keadaan = {
      id, kualitas: pengaturan ? pengaturan.nilai('kualitasAnimasi') : 'standard',
      emosi: st.ekspresi, bawaObjek: st.properti || null,
      idleKonteks: st.bergerak ? null
        : (dialogAktif && dialogAktif.pemeran !== id ? 'mendengarkan' : 'menunggu'),
      maksud: st.maksud || null,
      animasi: st.anim, postur: st.postur, ekspresi: st.ekspresi,
      lihatYaw, lihatPitch,
      ekspresiIntensitas: st.ekspresiIntensitas, lirikan: lirikanEfektif, aksen: st.aksen,
      properti: st.properti, intensitasGerak: cine('cineGerak', 1),
      gesture: st.gesture, gestureT: st.gestureT, gestureDurasi: st.gestureDurasi,
      bicara: !!(dialogAktif && dialogAktif.pemeran === id),
      bicaraTeks: dialogAktif && dialogAktif.pemeran === id ? dialogAktif.teks : null,
      bicaraLevel: dialogAktif && dialogAktif.pemeran === id &&
          elDurasiAudio(i, a.dialog.indexOf(dialogAktif)) && mesinSuara
        ? mesinSuara.levelDialog() : null,
      bicaraProgres: dialogAktif && dialogAktif.pemeran === id
        ? Math.max(0, Math.min(1, (tLokalDialog - (dialogAktif.mulai || 0)) /
            (elDurasiAudio(i, a.dialog.indexOf(dialogAktif)) ||
             dialogAktif.durasi || a.durasi || 3))) : 0,
    };
    if (F && fisikAktif()) {
      const kor = st.interaksi ? F.koreksiInteraksi(st.interaksi, st.pos) : null;
      let tanganLokal = null;
      if (kor && kor.tanganTarget) {
        const dx = kor.tanganTarget.x - st.pos.x, dz = kor.tanganTarget.z - st.pos.z;
        const depan = dx * Math.sin(st.hadap) + dz * Math.cos(st.hadap);
        tanganLokal = { depan, atas: kor.tanganTarget.y - (st.pos.y + F.DIM.bahuY) };
      }
      keadaan.fisik = {
        bergerak: st.bergerak, kecepatan: st.kecepatan || 0,
        jarakTempuh: st.jarakTempuh || 0, tanganLokal,
        duaTangan: !!(kor && kor.duaTangan),
        tanahDi: (zRel, sisi) => {
          const wx = st.pos.x + Math.sin(st.hadap) * zRel + Math.cos(st.hadap) * sisi * 0.17;
          const wz = st.pos.z + Math.cos(st.hadap) * zRel - Math.sin(st.hadap) * sisi * 0.17;
          return F.tinggiTanah(wx, wz, permukaan) - st.pos.y;
        },
      };
      st.kontak = kor && kor.kontak;
    }
    if (katalogAktif && pemeranPertama) Object.assign(keadaan, keadaanKatalog());
    pemeranPertama = false;
    if (p.karakter.setKamera) p.karakter.setKamera(camera);
    p.karakter.setKeadaan(keadaan);
    p.karakter.update(dtAnim !== undefined ? dtAnim : 1 / 30);
  }
  suaraFrame(t, i, a, dialogAktif, keadaanSemua);
  panggung.update(dtAnim !== undefined ? dtAnim : 1 / 30);
  if (efekCuaca) efekCuaca.update(dtAnim !== undefined ? dtAnim : 1 / 30);
  // cinematic: cahaya, partikel, kehalusan dari panel
  const cineTotal = cine('cineTotal', 1);
  window.Cinematic.halus = cine('cineHalus', 1);
  renderer.toneMappingExposure = 1.02 * cine('cineCahaya', 1);
  debu.material.opacity = 0.34 * cine('cinePartikel', 0.35) * cineTotal;
  debu.visible = debu.material.opacity > 0.005;
  const angin = cine('cineAngin', 0.4);
  debu.position.x = Math.sin(t * 0.11) * 1.4 * (0.4 + angin); // angin pelan
  debu.position.y = Math.sin(t * 0.07 + 2) * 0.35;
  // scene atmosphere: kabut/haze per waktu + slider
  const suasana = suasanaAdegan(i);
  const kabutDasar = { siang: 0.006, sore: 0.011, malam: 0.016 }[suasana.waktu] || 0.008;
  const kabut = kabutDasar * cine('cineKabut', 0.5) * 2 * cineTotal;
  if (kabut > 0.001) {
    if (!scene.fog) scene.fog = new THREE.FogExp2(0xcfd8e2, kabut);
    scene.fog.density = kabut;
    scene.fog.color.set(suasana.waktu === 'malam' ? 0x1c2438
      : suasana.waktu === 'sore' ? 0xe8c9a8 : 0xcfd8e2);
  } else scene.fog = null;
  // volumetric shaft mengikuti titik fokus, kuat per waktu hari
  const volKuat = cine('cineVolumetrik', 0.5) * cineTotal *
    ({ siang: 0.55, sore: 1, malam: 0.22 }[suasana.waktu] || 0.5);
  grupShaft.visible = volKuat > 0.02;
  if (grupShaft.visible && fokusInfo.titik) {
    grupShaft.position.set(fokusInfo.titik.x - 1.6, 0, fokusInfo.titik.z - 0.8);
    grupShaft.rotation.y = Math.sin(t * 0.05) * 0.05;
    for (const m of grupShaft.children)
      m.material.opacity = (m.name === 'debuShaft' ? 0.75 : 0.16) * volKuat;
    const ds = grupShaft.getObjectByName('debuShaft');
    if (ds) { ds.position.y = Math.sin(t * 0.13) * 0.3; ds.position.x = Math.sin(t * 0.09 + 1) * 0.4 * (0.4 + angin); }
  }
  gambarVizFisik(keadaanSemua, penghalang);
  const elStatusFisik = renderAktif ? null : $('statusFisik');
  if (elStatusFisik) {
    const baris = [...keadaanSemua.entries()].map(([id, st]) =>
      id + ': ' + (st.statusJalur || '-') +
      (st.statusGerak && st.statusGerak !== 'bergerak' && st.statusGerak !== 'diam'
        ? ' [' + st.statusGerak + (st.penyebabMacet ? ': ' + st.penyebabMacet : '') + ']' : '') +
      (st.meluncur ? ' meluncur' : '') +
      (st.tabrak && st.tabrak.length ? ' tabrak ' + st.tabrak.join(',') : ''));
    elStatusFisik.textContent = baris.length ? baris.join(' · ') : '';
    const elKamera = $('statusKamera');
    if (elKamera && window.__debugKamera) {
      const dk = window.__debugKamera;
      elKamera.textContent = 'Kamera ' + dk.preset + ' · skor komposisi ' +
        Math.round(dk.skor) + ' · sudut wajah ' + Math.round(dk.sudutWajah) + '° · ' +
        dk.alasan + (dk.alasanShot ? ' · shot: ' + dk.alasanShot : '');
    }
  }
  // render: lewat post shader bila cinematic menyala
  if (cineTotal > 0.03) {
    siapkanPost(layar.width, layar.height);
    const moodPanel = ($('cineMood') || {}).value || 'otomatis';
    const moodNama = moodPanel !== 'otomatis' ? moodPanel
      : (suasana.mood && suasana.mood !== 'otomatis' ? suasana.mood
        : suasana.waktu === 'sore' ? 'pagi' : suasana.waktu === 'malam' ? 'malam' : 'hangat');
    const grade = MOOD_GRADE[moodNama] || MOOD_GRADE.netral;
    matPost.uniforms.tWarna.value = rtPost.texture;
    matPost.uniforms.tKedalaman.value = rtPost.depthTexture;
    matPost.uniforms.fokusJarak.value =
      lerp(fokusInfo.jarak, fokusInfo.jarakB, fokusInfo.rack);
    matPost.uniforms.dofKuat.value = cine('cineDof', 0.25) * cineTotal;
    matPost.uniforms.hangat.value = grade[0] * cineTotal;
    matPost.uniforms.dingin.value = grade[1] * cineTotal;
    renderer.setRenderTarget(rtPost);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(scenePost, kameraPost);
  } else {
    renderer.render(scene, camera);
  }
  kompositCinematic(t, cineTotal);
  // komposit + teks
  if ($('subtitleOn').checked) gambarTeks(a, i, t);
  if (!renderAktif) {
    $('seek').value = totalDurasi ? Math.round(t / totalDurasi * 1000) : 0;
    $('waktu').textContent = fmt(t) + ' / ' + fmt(totalDurasi);
  }
}
function gambarTeks(a, idx, t) {
  const W = layar.width, H = layar.height, skala = +$('ukuranTeks').value;
  const tLokal = t - adeganMulai[idx];
  const dialog = a.dialog && a.dialog.length
    ? (a.dialog.find(d => d.mulai !== undefined && tLokal >= d.mulai && tLokal < d.mulai + (d.durasi || 3))
       || (a.dialog.some(d => d.mulai !== undefined) ? null
           : a.dialog[Math.min(a.dialog.length - 1, Math.floor(tLokal / a.durasi * a.dialog.length))]))
    : null;
  const teks = (dialog && dialog.teks) || a.subtitle || '';
  if (!teks) return;
  const nama = dialog ? (pemeran.get(dialog.pemeran)?.def.nama || dialog.pemeran) : '';
  const fs = Math.round(W * 0.052 * skala);
  ctx2d.font = `700 ${fs}px system-ui,"Segoe UI",sans-serif`;
  ctx2d.textAlign = 'center';
  const baris = bungkus(teks, W * 0.88);
  const tinggiBaris = fs * 1.25, total = baris.length * tinggiBaris + (nama ? fs * 0.9 : 0);
  const y0 = H - H * 0.045 - total;
  ctx2d.fillStyle = 'rgba(10,8,6,0.55)';
  const bw = Math.min(W * 0.94, Math.max(...baris.map(b => ctx2d.measureText(b).width)) + fs * 1.2);
  bulat(W / 2 - bw / 2, y0 - fs * 0.55, bw, total + fs * 0.9, fs * 0.45); ctx2d.fill();
  let y = y0 + fs * 0.35;
  if (nama) { ctx2d.fillStyle = '#ffb02e'; ctx2d.font = `800 ${Math.round(fs * 0.72)}px system-ui,sans-serif`; ctx2d.fillText(nama, W / 2, y); y += fs * 0.9; ctx2d.font = `700 ${fs}px system-ui,"Segoe UI",sans-serif`; }
  ctx2d.fillStyle = '#fff'; ctx2d.strokeStyle = 'rgba(0,0,0,.65)'; ctx2d.lineWidth = fs / 7;
  for (const b of baris) { ctx2d.strokeText(b, W / 2, y); ctx2d.fillText(b, W / 2, y); y += tinggiBaris; }
}
function bungkus(teks, maxW) {
  const kata = teks.split(/\s+/), baris = []; let cur = '';
  for (const k of kata) {
    if (ctx2d.measureText(cur + ' ' + k).width > maxW && cur) { baris.push(cur); cur = k; }
    else cur = cur ? cur + ' ' + k : k;
  }
  if (cur) baris.push(cur);
  return baris.slice(0, 3);
}
function bulat(x, y, w, h, r) {
  ctx2d.beginPath();
  ctx2d.moveTo(x + r, y); ctx2d.arcTo(x + w, y, x + w, y + h, r); ctx2d.arcTo(x + w, y + h, x, y + h, r);
  ctx2d.arcTo(x, y + h, x, y, r); ctx2d.arcTo(x, y, x + w, y, r); ctx2d.closePath();
}
const fmt = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

// ---------- musik prosedural + narasi ----------
let audioCtx = null, musikNode = null;
let mesinSuara = null, adeganSuaraTerakhir = -1, suaraRusak = false;
const langkahTerakhir = new Map(), gestureSuaraTerakhir = new Map();
// Audio TIDAK BOLEH membekukan Play: kegagalan AudioContext/suara hanya
// mematikan suara (dengan pesan di panel), timeline visual tetap jalan.
function pastikanSuara() {
  if (!window.Suara || suaraRusak) return null;
  try {
    if (!mesinSuara) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) throw new Error('AudioContext tidak tersedia');
      audioCtx = audioCtx || new AC();
      mesinSuara = window.Suara.buatSuara({ audioContext: audioCtx });
    }
    mesinSuara.aturVolume({ master: +($('volMaster')?.value ?? 0.9),
      sfx: +($('volSfx')?.value ?? 0.8), ambience: +($('volAmbience')?.value ?? 0.6),
      musik: +$('volMusik').value });
    if (mesinSuara.lanjutkan) {
      const p = mesinSuara.lanjutkan();
      if (p && p.catch) p.catch(() => {});
    }
    return mesinSuara;
  } catch (e) {
    suaraRusak = true; mesinSuara = null;
    status('Suara tidak bisa jalan (' + e.message + ') — pratinjau visual tetap diputar.');
    return null;
  }
}
const PERMUKAAN_PANGGUNG = { 'jalan-kampung':'aspal', 'pos-ronda':'kayu',
  'warung-kopi':'keramik', 'dalam-rumah':'keramik', 'mushola':'beton',
  'bengkel':'beton', 'minimarket':'keramik', 'lapangan':'rumput',
  'puskesmas':'keramik', 'balai-desa':'beton' };
const LOKASI_AMBIENCE_PANGGUNG = { 'jalan-kampung':'kampung',
  'warung-kopi':'warung', 'pos-ronda':'pos-ronda', 'dalam-rumah':'dalam-rumah',
  'mushola':'mushola', 'bengkel':'bengkel', 'minimarket':'minimarket',
  'lapangan':'lapangan', 'puskesmas':'puskesmas', 'balai-desa':'balai-desa' };
function suaraFrame(t, i, a, dialogAktif, keadaanSemua) {
  if (!main) return;
  try { suaraFrameDalam(t, i, a, dialogAktif, keadaanSemua); }
  catch (e) {
    if (!suaraRusak) status('Suara berhenti karena error (' + e.message +
      ') — pratinjau visual tetap diputar.');
    suaraRusak = true; mesinSuara = null;
  }
}
function suaraFrameDalam(t, i, a, dialogAktif, keadaanSemua) {
  const S = pastikanSuara(); if (!S) return;
  const suasana = suasanaAdegan(i);
  if (i !== adeganSuaraTerakhir) {
    adeganSuaraTerakhir = i;
    const lokasi = LOKASI_AMBIENCE_PANGGUNG[suasana.panggung] || suasana.panggung;
    S.ambience(lokasi, suasana.waktu,
      suasana.cuaca === 'hujan' ? 'hujan-deras'
        : suasana.cuaca === 'salju' ? 'angin' : suasana.cuaca || 'cerah');
    // musik mood mengikuti adegan; panel tanpa = hening, ruang hening dihormati
    const jenisMusik = $('musik').value === 'tanpa' ? 'hening'
      : ((suasana.musik && suasana.musik.jenis) || $('musik').value);
    S.musik(jenisMusik,
      (suasana.musik && suasana.musik.volume) ?? +$('volMusik').value);
  }
  S.ducking(!!dialogAktif);
  elPutarDialog(t, S, keadaanSemua);
  S.aturPendengar({ x: camera.position.x, y: camera.position.y, z: camera.position.z });
  for (const [id, st] of keadaanSemua) {
    // footstep dari jarak tempuh kaki sebenarnya (tiap panjang langkah),
    // bukan durasi animasi; berhenti bergerak = berhenti berbunyi
    const stride = st.anim === 'lari' ? 1.4 : 0.8;
    const n = Math.floor((st.jarakTempuh || 0) / stride);
    if (st.bergerak && langkahTerakhir.get(id) !== n) {
      langkahTerakhir.set(id, n);
      S.langkah(PERMUKAAN_PANGGUNG[suasana.panggung] || 'tanah',
        { x: st.pos.x, y: st.pos.y, z: st.pos.z }, st.kecepatan || 1.55, { sumber: id });
    }
    // suara interaksi dari event gesture yang benar-benar mulai
    const kunci = st.gesture ? id + ':' + st.gesture + ':' + Math.round((t - (st.gestureT || 0)) * 10) : null;
    if (kunci && gestureSuaraTerakhir.get(id) !== kunci) {
      gestureSuaraTerakhir.set(id, kunci);
      const peta = { 'pegang-kentongan':'kentongan', 'menyapu':'sapu',
        'pegang-payung':'payung', 'serahkan':'gelas-meja', 'jatuh-tersandung':'jatuh' };
      if (peta[st.gesture]) S.kejadian(peta[st.gesture],
        { x: st.pos.x, y: st.pos.y + 1, z: st.pos.z }, { sumber: id });
    }
  }
}
function polaMusik(jenis) {
  return {
    ceria: { tempo: 132, nada: [523, 587, 659, 784, 659, 587, 523, 587], bass: [131, 196, 175, 196] },
    tenang: { tempo: 84, nada: [392, 440, 494, 587, 494, 440], bass: [98, 147, 131, 147] },
    malam: { tempo: 72, nada: [330, 392, 440, 392, 330, 294], bass: [82, 110, 98, 110] },
    sedih: { tempo: 54, nada: [440, 523, 659, 587, 523, 494, 440, 392], bass: [110, 87, 98, 82], pad: true },
    tegang: { tempo: 96, nada: [220, 220, 233, 220, 311, 311, 220, 233], bass: [73, 73, 78, 73], denyut: true },
    hangat: { tempo: 84, nada: [440, 494, 523, 494, 440, 370, 440, 330], bass: [110, 147, 131, 147], pad: true },
    lucu: { tempo: 148, nada: [587, 880, 740, 880, 988, 880, 740, 659], bass: [147, 196, 175, 196] },
  }[jenis];
}
function jadwalMusik(ctx, tujuan, jenis, volume, durasi, offset) {
  offset = offset || 0;
  const p = polaMusik(jenis); if (!p) return;
  const gain = ctx.createGain(); gain.gain.value = volume * 0.16; gain.connect(tujuan);
  const langkah = 60 / p.tempo / 2;
  for (let t = 0, i = 0; t < durasi; t += langkah, i++) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = jenis === 'sedih' || jenis === 'malam' ? 'sine' : 'triangle';
    // variasi: bar ke-5..8 pola melodi dibalik urutannya, tidak monoton
    const variasi = Math.floor(i / (p.nada.length * 4)) % 2;
    o.frequency.value = variasi
      ? p.nada[p.nada.length - 1 - (i % p.nada.length)]
      : p.nada[i % p.nada.length];
    g.gain.setValueAtTime(0.9, ctx.currentTime + offset + t);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + t + langkah * (jenis === 'sedih' ? 1.9 : 0.95));
    o.connect(g); g.connect(gain); o.start(ctx.currentTime + offset + t); o.stop(ctx.currentTime + offset + t + langkah * 2);
    if (p.pad && i % 8 === 0) {
      const akar = p.bass[(i / 8 | 0) % p.bass.length] * 2;
      for (const rasio of [1, 1.189, 1.498]) {
        const po = ctx.createOscillator(), pg = ctx.createGain();
        po.type = 'sine'; po.frequency.value = akar * rasio;
        pg.gain.setValueAtTime(0.0001, ctx.currentTime + offset + t);
        pg.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + offset + t + langkah * 3);
        pg.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + t + langkah * 8);
        po.connect(pg); pg.connect(gain);
        po.start(ctx.currentTime + offset + t); po.stop(ctx.currentTime + offset + t + langkah * 8);
      }
    }
    if (p.denyut && i % 2 === 0) { // denyut bass tegang
      const b = ctx.createOscillator(), bg = ctx.createGain();
      b.type = 'sine'; b.frequency.value = p.bass[(i / 8 | 0) % p.bass.length];
      bg.gain.setValueAtTime(0.55, ctx.currentTime + offset + t);
      bg.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + t + langkah * 0.9);
      b.connect(bg); bg.connect(gain); b.start(ctx.currentTime + offset + t); b.stop(ctx.currentTime + offset + t + langkah);
    }
    if (i % 4 === 0) {
      const b = ctx.createOscillator(), bg = ctx.createGain();
      b.type = 'sine'; b.frequency.value = p.bass[(i / 4 | 0) % p.bass.length];
      bg.gain.setValueAtTime(0.7, ctx.currentTime + offset + t);
      bg.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + t + langkah * 3.8);
      b.connect(bg); bg.connect(gain); b.start(ctx.currentTime + offset + t); b.stop(ctx.currentTime + offset + t + langkah * 4);
    }
  }
  return gain;
}
// Musik mengikuti suasana tiap adegan (jenis bisa berganti di tengah
// cerita); panel "tanpa" mematikan semuanya.
function jadwalMusikNaskah(ctx, tujuan, dariT) {
  if ($('musik').value === 'tanpa') return null;
  const wadah = ctx.createGain(); wadah.connect(tujuan);
  for (let i = 0; i < naskah.adegan.length; i++) {
    const mulai = adeganMulai[i], akhir = mulai + naskah.adegan[i].durasi;
    if (akhir <= dariT) continue;
    const s = suasanaAdegan(i);
    const jenis = (s.musik && s.musik.jenis) || 'ceria';
    if (jenis === 'tanpa') continue;
    const vol = naskah.adegan[i].musik ? (s.musik.volume ?? 0.4) : +$('volMusik').value;
    jadwalMusik(ctx, wadah, jenis, vol, akhir - Math.max(mulai, dariT),
      Math.max(0, mulai - dariT));
  }
  return wadah;
}
function mulaiMusikPreview() {
  hentiMusikPreview();
  if ($('musik').value === 'tanpa') return;
  audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
  musikNode = jadwalMusikNaskah(audioCtx, audioCtx.destination, tSekarang);
}
function hentiMusikPreview() { if (musikNode) { try { musikNode.disconnect(); } catch (e) {} musikNode = null; } }
function ucapNarasi(teks) {
  if (!$('narasiOn').checked || !teks || !window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(teks);
  u.lang = 'id-ID'; u.volume = +$('volNarasi').value; u.rate = 1.02;
  const v = speechSynthesis.getVoices().find(v => v.lang && v.lang.startsWith('id'));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}


// ---------- suara dialog ElevenLabs ----------
// Kunci API hanya disimpan lokal (localStorage WebView laptop user),
// tidak pernah masuk naskah/editor/repo. Tanpa kunci/gagal API: animasi
// tetap jalan subtitle saja, pesan jelas di panel, Play tidak membeku.
const EL = window.ElevenLabsMaker || null;
const elCache = EL ? EL.buatCache() : null;
let elDaftarSuara = [];                 // voices dari akun user
const elAudio = new Map();              // kunciCache -> {buffer, durasi}
const elTerpicu = new Set();            // baris yang sudah diputar sesi ini
let elGenerateAktif = false;
function elSimpanLokal(kunci, nilai) {
  try { localStorage.setItem(kunci, nilai); } catch (e) { /* storage penuh/diblokir */ }
}
function elAmbilLokal(kunci) {
  try { return localStorage.getItem(kunci) || ''; } catch (e) { return ''; }
}
let elSetelan = { aktif: true, model: EL ? EL.MODEL_BAWAAN : '', pemetaan: {} };
try { Object.assign(elSetelan, JSON.parse(elAmbilLokal('maker.elevenlabs.setelan') || '{}')); }
catch (e) { /* setelan rusak -> bawaan */ }
function elSimpanSetelan() {
  elSimpanLokal('maker.elevenlabs.setelan', JSON.stringify(elSetelan));
}
function elKunciApi() { return elAmbilLokal('maker.elevenlabs.kunci').trim(); }
function elStatus(teks) { const el = $('elStatus'); if (el) el.textContent = teks; }
function elPemetaanUntuk(def, dialog) {
  const simpan = elSetelan.pemetaan[def.id] || {};
  const dariNaskah = (dialog && dialog.suara) || def.suara || {};
  const profil = EL.profilBawaan(def);
  let voiceId = simpan.voiceId || dariNaskah.voiceId || dariNaskah.voice_id || null;
  let namaSuara = null;
  if (voiceId) {
    const v = elDaftarSuara.find(x => x.voice_id === voiceId);
    namaSuara = v ? v.name : voiceId;
  } else if (elDaftarSuara.length) {
    const v = EL.pilihSuaraOtomatis(elDaftarSuara, profil);
    if (v) { voiceId = v.voice_id; namaSuara = v.name + ' (otomatis)'; }
  }
  const ambil = (a, b, c) => a !== undefined && a !== null ? a
    : (b !== undefined && b !== null ? b : c);
  return { voiceId, label: namaSuara || ('otomatis: ' + profil.label),
    pengaturan: {
      stability: ambil(simpan.stability, ambil(dariNaskah.stability, dariNaskah.stabilitas), profil.stability),
      similarityBoost: ambil(simpan.similarityBoost, dariNaskah.similarityBoost, profil.similarityBoost),
      style: ambil(simpan.style, ambil(dariNaskah.style, dariNaskah.emosi), profil.style),
      speakerBoost: profil.speakerBoost,
    } };
}
function elBarisDialog() {
  if (!EL || !naskah) return [];
  const rencana = EL.rencana(naskah, elPemetaanUntuk, elSetelan.model, null);
  const perAdegan = new Map();
  for (const b of rencana.baris) {
    const a = naskah.adegan[b.adegan], d = a.dialog[b.dialog];
    let mulaiLokal = d.mulai;
    if (mulaiLokal === undefined) {
      const kursor = perAdegan.get(b.adegan) || 0;
      mulaiLokal = kursor;
      perAdegan.set(b.adegan, kursor +
        (d.durasi || EL.estimasiDurasi(d.teks)) + 0.3);
    }
    b.mulaiAbs = adeganMulai[b.adegan] + mulaiLokal;
    b.mulaiLokal = mulaiLokal;
  }
  return rencana.baris;
}
function elDurasiAudio(idxAdegan, idxDialog) {
  const b = elBarisDialog().find(x => x.adegan === idxAdegan && x.dialog === idxDialog);
  const audio = b && elAudio.get(b.kunci);
  return audio ? audio.durasi : null;
}
function elDialogBelumDigenerate() {
  if (!EL || !elSetelan.aktif) return 0;
  return elBarisDialog().filter(b => b.voiceId && !elAudio.has(b.kunci)).length;
}
async function elDekode(buffer) {
  audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx.decodeAudioData(buffer.slice(0));
}
async function elMuatCacheDialog() {
  if (!EL || !naskah) return;
  try {
    for (const b of elBarisDialog()) {
      if (!b.voiceId || elAudio.has(b.kunci)) continue;
      const tersimpan = await elCache.get(b.kunci);
      if (tersimpan) {
        const buffer = await elDekode(tersimpan);
        elAudio.set(b.kunci, { buffer, durasi: buffer.duration });
      }
    }
  } catch (e) { /* cache rusak: generate ulang saja */ }
  elPerbaruiEstimasi();
}
async function elPerbaruiEstimasi() {
  const el = $('elEstimasi'); if (!el || !EL || !naskah) return;
  const kunciDiCache = new Set(elAudio.keys());
  try { for (const k of await elCache.kunciSemua()) kunciDiCache.add(k); }
  catch (e) { /* abaikan */ }
  const r = EL.rencana(naskah, elPemetaanUntuk, elSetelan.model, kunciDiCache);
  const tanpaSuara = r.baris.filter(b => !b.voiceId).length;
  el.textContent = r.baris.length + ' baris dialog • ' + r.totalKarakter +
    ' karakter • ' + r.barisCache + ' sudah di cache • generate berikutnya ±' +
    r.karakterGenerate + ' karakter kuota (' + r.barisGenerate + ' baris)' +
    (tanpaSuara ? ' • ⚠ ' + tanpaSuara + ' baris belum punya suara: muat daftar suara dulu' : '');
}
function elSegarkanPanel() {
  if (!EL) return;
  const selModel = $('elModel');
  if (selModel && !selModel.options.length)
    for (const m of EL.MODEL) {
      const o = document.createElement('option');
      o.value = m.id; o.textContent = m.label; selModel.appendChild(o);
    }
  if (selModel) selModel.value = elSetelan.model;
  const cek = $('elAktif'); if (cek) cek.checked = elSetelan.aktif !== false;
  const inp = $('elKunci');
  if (inp && document.activeElement !== inp) inp.value = elKunciApi();
  const wadah = $('elPemeran');
  if (wadah && naskah) {
    wadah.innerHTML = '';
    for (const def of naskah.pemeran) {
      const profil = EL.profilBawaan(def);
      const simpan = elSetelan.pemetaan[def.id] || {};
      const baris = document.createElement('div');
      baris.className = 'baris';
      const label = document.createElement('label');
      label.textContent = '🎙 ' + (def.nama || def.id);
      label.title = 'Profil bawaan: ' + profil.label;
      const sel = document.createElement('select');
      const optAuto = document.createElement('option');
      optAuto.value = ''; optAuto.textContent = 'Otomatis (' + profil.label + ')';
      sel.appendChild(optAuto);
      const ids = new Set(elDaftarSuara.map(v => v.voice_id));
      if (simpan.voiceId && !ids.has(simpan.voiceId)) {
        const o = document.createElement('option');
        o.value = simpan.voiceId; o.textContent = simpan.voiceId; sel.appendChild(o);
      }
      for (const v of elDaftarSuara) {
        const o = document.createElement('option');
        o.value = v.voice_id;
        const lab = v.labels || {};
        o.textContent = v.name + (lab.gender || lab.age
          ? ' (' + [lab.gender, lab.age].filter(Boolean).join(', ') + ')' : '');
        sel.appendChild(o);
      }
      sel.value = simpan.voiceId || '';
      sel.onchange = () => {
        elSetelan.pemetaan[def.id] = { ...simpan, voiceId: sel.value || undefined };
        elSimpanSetelan(); elMuatCacheDialog();
      };
      baris.append(label, sel);
      wadah.appendChild(baris);
      for (const [kunciSet, teks, nilaiBawaan] of [
          ['stability', 'Stabilitas', profil.stability],
          ['style', 'Emosi', profil.style]]) {
        const r = document.createElement('div'); r.className = 'baris';
        const l = document.createElement('label');
        l.textContent = '↳ ' + teks; l.style.paddingLeft = '14px';
        const inpR = document.createElement('input');
        inpR.type = 'range'; inpR.min = 0; inpR.max = 1; inpR.step = 0.05;
        inpR.value = simpan[kunciSet] !== undefined ? simpan[kunciSet] : nilaiBawaan;
        inpR.onchange = () => {
          elSetelan.pemetaan[def.id] = { ...(elSetelan.pemetaan[def.id] || {}),
            [kunciSet]: +inpR.value };
          elSimpanSetelan(); elMuatCacheDialog();
        };
        r.append(l, inpR); wadah.appendChild(r);
      }
    }
  }
  elPerbaruiEstimasi();
}
function elKlien() { return EL.buatKlien({ apiKey: elKunciApi() }); }
async function elTesDanMuatSuara() {
  if (!EL) return;
  elStatus('Menghubungi ElevenLabs…');
  try {
    const klien = elKlien();
    const tes = await klien.tesKoneksi();
    elDaftarSuara = await klien.daftarSuara();
    elStatus('✅ Terhubung' + (tes.tier ? ' (' + tes.tier + ')' : '') +
      (tes.karakterTersisa !== null
        ? ' • sisa kuota ±' + tes.karakterTersisa.toLocaleString('id-ID') + ' karakter' : '') +
      ' • ' + elDaftarSuara.length + ' suara dimuat. Pilih suara per pemeran di atas.');
    elSegarkanPanel(); elMuatCacheDialog();
  } catch (e) {
    elStatus('⚠ ' + e.message + ' Animasi tetap jalan subtitle saja.');
  }
}
async function elGenerateDialog() {
  if (!EL || elGenerateAktif || !naskah) return;
  if (!elDaftarSuara.length && elBarisDialog().some(b => !b.voiceId)) {
    await elTesDanMuatSuara();
    if (elBarisDialog().some(b => !b.voiceId)) return;
  }
  const kunciDiCache = new Set(elAudio.keys());
  try { for (const k of await elCache.kunciSemua()) kunciDiCache.add(k); }
  catch (e) { /* abaikan */ }
  const r = EL.rencana(naskah, elPemetaanUntuk, elSetelan.model, kunciDiCache);
  if (r.barisGenerate > 0 && !confirm(
      'Generate ' + r.barisGenerate + ' baris dialog ElevenLabs?\n' +
      'Perkiraan kuota: ±' + r.karakterGenerate + ' karakter' +
      (r.barisCache ? ' (' + r.barisCache + ' baris sudah di cache, gratis)' : '') +
      '.\nHasilnya di-cache lokal, teks+suara yang sama tidak digenerate ulang.')) {
    elStatus('Generate dibatalkan. Dialog tetap subtitle saja.');
    return;
  }
  elGenerateAktif = true;
  const btn = $('elGenerate'); if (btn) btn.disabled = true;
  try {
    const klien = elKlien();
    let selesai = 0;
    for (const b of r.unik) {
      if (elAudio.has(b.kunci)) continue;
      const tersimpan = await elCache.get(b.kunci);
      if (tersimpan) {
        const buffer = await elDekode(tersimpan);
        elAudio.set(b.kunci, { buffer, durasi: buffer.duration });
        continue;
      }
      elStatus('Generate dialog ' + (++selesai) + '/' + r.barisGenerate +
        ': ' + b.pemeran + ' — “' + b.teks.slice(0, 48) + '…”');
      const mp3 = await klien.tts({ teks: b.teks, voiceId: b.voiceId,
        model: elSetelan.model, pengaturan: b.pengaturan });
      await elCache.put(b.kunci, mp3);
      const buffer = await elDekode(mp3);
      elAudio.set(b.kunci, { buffer, durasi: buffer.duration });
    }
    // sinkron: durasi dialog/adegan mengikuti audio asli
    const durasiBaris = new Map();
    for (const b of elBarisDialog()) {
      const audio = elAudio.get(b.kunci);
      if (audio) durasiBaris.set(b.adegan + ':' + b.dialog, audio.durasi);
    }
    if (EL.sesuaikanDurasi(naskah, durasiBaris)) {
      $('editor').value = JSON.stringify(naskah, null, 2);
      await terapkanNaskah(naskah, true);
    }
    elStatus('✅ Suara dialog siap (' + elAudio.size + ' baris di cache). ' +
      'Tekan Putar — musik otomatis mengecil saat dialog, mulut mengikuti suara.');
  } catch (e) {
    elStatus('⚠ Generate berhenti: ' + e.message +
      ' Baris yang sudah jadi tetap di cache; sisanya subtitle saja.');
  } finally {
    elGenerateAktif = false;
    if (btn) btn.disabled = false;
    elPerbaruiEstimasi();
  }
}
// Putar baris dialog yang waktunya tiba (preview + render Cepat).
function elPutarDialog(t, S, keadaanSemua) {
  if (!EL || elSetelan.aktif === false || kecepatanQC !== 1) return;
  for (const b of elBarisDialog()) {
    const audio = elAudio.get(b.kunci);
    if (!audio) continue;
    const kunciPutar = b.kunci + '@' + b.mulaiAbs.toFixed(2);
    if (t >= b.mulaiAbs && t < b.mulaiAbs + audio.durasi &&
        !elTerpicu.has(kunciPutar)) {
      elTerpicu.add(kunciPutar);
      const st = keadaanSemua && keadaanSemua.get(b.pemeran);
      const pos = st ? { x: st.pos.x, y: st.pos.y + 2.05, z: st.pos.z } : null;
      S.dialogBuffer(audio.buffer, pos, { offset: t - b.mulaiAbs,
        sumber: b.pemeran, volume: +$('volNarasi').value });
    }
  }
}
{ // wiring panel ElevenLabs
  const inp = $('elKunci');
  if (inp) inp.onchange = () => {
    elSimpanLokal('maker.elevenlabs.kunci', inp.value.trim());
    elStatus(inp.value.trim()
      ? 'Kunci tersimpan lokal. Klik Tes koneksi.'
      : 'Kunci dihapus dari laptop ini.');
  };
  const lihat = $('elLihatKunci');
  if (lihat && inp) lihat.onclick = () =>
    { inp.type = inp.type === 'password' ? 'text' : 'password'; };
  const cek = $('elAktif');
  if (cek) cek.onchange = () => { elSetelan.aktif = cek.checked; elSimpanSetelan(); };
  const selModel = $('elModel');
  if (selModel) selModel.onchange = () => {
    elSetelan.model = selModel.value; elSimpanSetelan(); elMuatCacheDialog(); };
  const btnTes = $('elTes'); if (btnTes) btnTes.onclick = elTesDanMuatSuara;
  const btnMuat = $('elMuatSuara'); if (btnMuat) btnMuat.onclick = elTesDanMuatSuara;
  const btnGen = $('elGenerate'); if (btnGen) btnGen.onclick = elGenerateDialog;
}


// ---------- katalog gesture/ekspresi (pratinjau klik) ----------
let katalogAktif = null, katalogT = 0, katalogRaf = null;
let katalogEkspresi = 'senang';
function keadaanKatalog() {
  const G = window.Gesture;
  const k = { animasi: 'idle', postur: 'berdiri', ekspresi: katalogEkspresi,
    ekspresiIntensitas: +$('intensitasWajah').value, lirikan: null,
    aksen: katalogAktif && katalogAktif.jenis === 'aksen' ? katalogAktif.nama : undefined,
    properti: undefined, gesture: null, gestureT: null, gestureDurasi: 0,
    bicara: katalogAktif && katalogAktif.jenis === 'ekspresi',
    bicaraTeks: 'Halo warga, apa kabar semua hari ini?',
    bicaraProgres: (katalogT % 3.2) / 3.2 };
  if (!katalogAktif) return k;
  if (katalogAktif.jenis === 'postur') k.postur = katalogAktif.nama;
  else if (katalogAktif.jenis === 'gesture') {
    k.gesture = katalogAktif.nama;
    if (G.TAHAN.includes(katalogAktif.nama)) k.gestureT = null;
    else {
      const dur = G.GESTURE[katalogAktif.nama] || 2;
      k.gestureDurasi = dur;
      k.gestureT = katalogT % (dur + 0.7);
    }
    if (['makan', 'menulis', 'menjahit', 'berhitung-uang'].includes(katalogAktif.nama))
      k.postur = 'duduk';
  }
  return k;
}
function mulaiKatalog(jenis, nama) {
  pause();
  if (jenis === 'ekspresi') katalogEkspresi = nama;
  katalogAktif = { jenis, nama };
  katalogT = 0;
  document.querySelectorAll('#katalog button').forEach(b =>
    b.classList.toggle('on', b.dataset.jenis === jenis && b.dataset.nama === nama));
  status('Pratinjau katalog: ' + nama + ' — tekan Putar untuk kembali ke naskah.');
  cancelAnimationFrame(katalogRaf);
  let lalu = performance.now();
  const langkah = now => {
    if (!katalogAktif) return;
    katalogT += Math.min(0.05, (now - lalu) / 1000); lalu = now;
    gambarFrame(tSekarang, 1 / 60);
    katalogRaf = requestAnimationFrame(langkah);
  };
  katalogRaf = requestAnimationFrame(langkah);
}
function hentiKatalog() {
  katalogAktif = null; cancelAnimationFrame(katalogRaf);
  document.querySelectorAll('#katalog button.on').forEach(b => b.classList.remove('on'));
}
function bangunKatalog() {
  const G = window.Gesture, wadah = $('katalog');
  if (!G || !wadah) return;
  const buatGrup = (judul, daftar, jenis) => {
    const h = document.createElement('div'); h.className = 'katalog-judul';
    h.textContent = judul; wadah.appendChild(h);
    const grid = document.createElement('div'); grid.className = 'katalog-grid';
    for (const nama of daftar) {
      const b = document.createElement('button');
      b.textContent = nama; b.dataset.jenis = jenis; b.dataset.nama = nama;
      b.onclick = () => mulaiKatalog(jenis, nama);
      grid.appendChild(b);
    }
    wadah.appendChild(grid);
  };
  for (const [kelompok, daftar] of Object.entries(G.EKSPRESI_KELOMPOK))
    buatGrup('😊 ' + kelompok, daftar, 'ekspresi');
  buatGrup('💢 Aksen di atas kepala', G.AKSEN, 'aksen');
  buatGrup('🧍 Postur', G.POSTUR, 'postur');
  for (const [kelompok, daftar] of Object.entries(G.KATALOG))
    buatGrup(kelompok, daftar, 'gesture');
}

// ---------- visualisasi fisik & validator (QC) ----------
function gambarVizFisik(keadaanSemua, penghalang) {
  const mau = id => { const el = $(id); return el && el.checked; };
  const aktif = mau('vizCollider') || mau('vizKontak') || mau('vizCG') ||
    mau('vizJejak') || mau('vizSendi') || mau('vizJalur') || mau('vizKamera');
  grupViz.visible = !!aktif;
  while (grupViz.children.length) {
    const c = grupViz.children.pop();
    c.traverse(o => { if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose(); });
  }
  if (!aktif || !window.Fisik) return;
  const F = window.Fisik;
  const garis = (titik, warna) => {
    const g = new THREE.BufferGeometry().setFromPoints(
      titik.map(p => new THREE.Vector3(p.x, p.y, p.z)));
    grupViz.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: warna })));
  };
  const kotakGaris = (x, y, z, w, h, d, warna) => {
    const e = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d));
    const m = new THREE.LineSegments(e, new THREE.LineBasicMaterial({ color: warna }));
    m.position.set(x, y, z); grupViz.add(m);
  };
  if (mau('vizKamera') && window.__debugKamera) {
    const dk = window.__debugKamera;
    kotakGaris(dk.pos.x, dk.pos.y, dk.pos.z, 0.4, 0.3, 0.4, 0xffffff);
    kotakGaris(dk.target.x, dk.target.y, dk.target.z, 0.25, 0.25, 0.25, 0x3a7bd5);
    garis([{ x: dk.pos.x, y: dk.pos.y, z: dk.pos.z },
           { x: dk.target.x, y: dk.target.y, z: dk.target.z }],
      dk.masalah && dk.masalah.length ? 0xff2222 : 0x2ea36b);
    // frustum kasar: empat garis dari kamera melewati target
    const arahV = { x: dk.target.x - dk.pos.x, y: dk.target.y - dk.pos.y,
      z: dk.target.z - dk.pos.z };
    for (const [ox, oy] of [[-1.4, 0.9], [1.4, 0.9], [-1.4, -0.9], [1.4, -0.9]])
      garis([{ x: dk.pos.x, y: dk.pos.y, z: dk.pos.z },
        { x: dk.pos.x + arahV.x * 1.6 + ox, y: dk.pos.y + arahV.y * 1.6 + oy,
          z: dk.pos.z + arahV.z * 1.6 }], 0x888888);
  }
  if (mau('vizCollider'))
    for (const k of penghalang || [])
      kotakGaris(k.x || 0, (k.tinggi || 3) / 2, k.z || 0, k.w || 1, k.tinggi || 3, k.d || 1, 0xe4572e);
  for (const [id, st] of keadaanSemua || []) {
    const p = pemeran.get(id);
    if (mau('vizCollider')) {
      // capsule collider karakter (kuning), lingkungan merah di atas
      // three versi bundel belum punya CapsuleGeometry: silinder +
      // dua bola ujung = kapsul wireframe yang sama bentuknya
      const kapsul = new THREE.Group();
      const bahanKapsul = new THREE.MeshBasicMaterial(
        { color: 0xffb02e, wireframe: true, transparent: true, opacity: 0.55 });
      const silinder = new THREE.Mesh(new THREE.CylinderGeometry(
        F.RADIUS_KAPSUL, F.RADIUS_KAPSUL, F.DIM.tinggi - F.RADIUS_KAPSUL * 2, 10, 1, true),
        bahanKapsul);
      kapsul.add(silinder);
      for (const dy of [-1, 1]) {
        const bola = new THREE.Mesh(
          new THREE.SphereGeometry(F.RADIUS_KAPSUL, 10, 6), bahanKapsul);
        bola.position.y = dy * (F.DIM.tinggi / 2 - F.RADIUS_KAPSUL);
        kapsul.add(bola);
      }
      kapsul.position.set(st.pos.x, st.pos.y + F.DIM.tinggi / 2, st.pos.z);
      grupViz.add(kapsul);
    }
    if (mau('vizJalur')) {
      const sj = statusJalurTerakhir[id];
      if (sj && sj.jalur && sj.jalur.length > 1) {
        garis(sj.jalur.map(p => ({ x: p.x, y: st.pos.y + 0.12, z: p.z })),
          sj.status === 'unreachable' ? 0xff2222 : 0x2ea36b);
        if (sj.tujuan) kotakGaris(sj.tujuan.x, st.pos.y + 0.3, sj.tujuan.z,
          0.35, 0.6, 0.35, sj.status === 'unreachable' ? 0xff2222 : 0x3a7bd5);
      }
      if (st.tabrak && st.tabrak.length)
        kotakGaris(st.pos.x, st.pos.y + 2.95, st.pos.z, 0.55, 0.2, 0.55, 0xff2222);
    }
    if (mau('vizKontak') && p) {
      for (const sisi of [-1, 1]) {
        const k = F.targetKaki(sisi, st.jarakTempuh || 0, st.kecepatan || 0);
        const wx = st.pos.x + Math.sin(st.hadap) * k.z + Math.cos(st.hadap) * k.x;
        const wz = st.pos.z + Math.cos(st.hadap) * k.z - Math.sin(st.hadap) * k.x;
        kotakGaris(wx, st.pos.y + k.y + 0.03, wz, 0.3, 0.06, 0.42,
          k.stance ? 0x2ea36b : 0x3a7bd5);
      }
    }
    if (mau('vizCG')) {
      const cg = F.pusatGravitasi({ kecepatan: st.kecepatan || 0,
        fase: (st.jarakTempuh || 0) / 1.6 * Math.PI * 2 });
      kotakGaris(st.pos.x + Math.cos(st.hadap) * cg.x + Math.sin(st.hadap) * cg.z,
        st.pos.y + cg.y,
        st.pos.z - Math.sin(st.hadap) * cg.x + Math.cos(st.hadap) * cg.z,
        0.16, 0.16, 0.16, 0xff4fd8);
      garis([{ x: st.pos.x, y: st.pos.y + cg.y, z: st.pos.z },
             { x: st.pos.x, y: st.pos.y, z: st.pos.z }], 0xff4fd8);
    }
    if (mau('vizJejak')) {
      const fs = stateFisik(id);
      if (fs.jejak.length > 1) garis(fs.jejak, 0xffe08a);
    }
    if (mau('vizSendi') && p && p.karakter.sendiDilanggar &&
        p.karakter.sendiDilanggar.length)
      kotakGaris(st.pos.x, st.pos.y + 2.9, st.pos.z, 0.5, 0.18, 0.5, 0xff2222);
  }
}
// Sampel seluruh timeline (tanpa render) lalu validasi fisik.
function jalankanValidator() {
  if (!window.Fisik || !naskah) return [];
  const F = window.Fisik;
  // sampling adaptif: naskah panjang tidak membuat validator menggantung
  const fpsSampel = Math.max(2, Math.min(15, 1200 / Math.max(1, totalDurasi)));
  const frames = [];
  const permukaan = F.permukaanDariNaskah(naskah);
  const interaksi = [];
  let acc = 0;
  naskah.adegan.forEach(a => {
    for (const aksi of a.aksi || [])
      if (aksi.interaksi && aksi.interaksi.titik &&
          ['meja','pintu','ambil','dorong'].includes(aksi.interaksi.jenis))
        interaksi.push({ pemeran: aksi.pemeran, jenis: aksi.interaksi.jenis,
          titik: aksi.interaksi.titik, tinggi: aksi.interaksi.tinggi,
          mulai: acc + (aksi.mulai || 0), selesai: acc + a.durasi });
    acc += a.durasi;
  });
  const jarak = new Map(), hadapHalus = new Map();
  const penghalangAwal = F.daftarColliderLingkungan(naskah, suasanaAdegan(0).panggung);
  for (let t = 0; t <= totalDurasi; t += 1 / fpsSampel) {
    const { i, a } = adeganPada(t);
    const frame = { t, pemeran: {} };
    for (const id of pemeran.keys()) {
      if (a.tampil && !a.tampil.includes(id)) continue;
      const st = posisiPemeran(id, t);
      const sbl = frames.length && frames[frames.length - 1].pemeran[id];
      if (st.postur === 'berdiri' &&
          st.gesture !== 'lompat' && st.gesture !== 'lompat-kegirangan')
        st.pos.y = F.tinggiTanah(st.pos.x, st.pos.z, permukaan); // ground snap
      if (sbl && Math.hypot(st.pos.x - sbl.pos.x, st.pos.z - sbl.pos.z) < 1.2) {
        const hasil = F.sweptAABB(sbl.pos, st.pos, { x: F.RADIUS_KAPSUL, z: F.RADIUS_KAPSUL }, penghalangAwal);
        st.pos.x = hasil.pos.x; st.pos.z = hasil.pos.z;
      }
      if (!hadapHalus.has(id)) hadapHalus.set(id, st.hadap);
      else {
        let beda = st.hadap - hadapHalus.get(id);
        while (beda > Math.PI) beda -= Math.PI * 2;
        while (beda < -Math.PI) beda += Math.PI * 2;
        hadapHalus.set(id, hadapHalus.get(id) +
          jepit(beda, -3.4 / fpsSampel, 3.4 / fpsSampel));
      }
      st.hadap = hadapHalus.get(id);
      const d = sbl ? Math.hypot(st.pos.x - sbl.pos.x, st.pos.z - sbl.pos.z) : 0;
      jarak.set(id, (jarak.get(id) || 0) + (d < 1.2 ? d : 0));
      const v = d * fpsSampel;
      const kaki = sisi => {
        const k = F.targetKaki(sisi, jarak.get(id), st.bergerak ? Math.max(v, 0.8) : 0);
        return { x: st.pos.x + Math.sin(st.hadap) * k.z + Math.cos(st.hadap) * k.x,
          y: st.pos.y + k.y,
          z: st.pos.z + Math.cos(st.hadap) * k.z - Math.sin(st.hadap) * k.x,
          stance: k.stance };
      };
      let pose = {};
      if (window.Gesture)
        pose = window.Gesture.hitung({ animasi: st.anim, postur: st.postur,
          gesture: st.gesture, gestureT: st.gestureT,
          gestureDurasi: st.gestureDurasi, ekspresi: st.ekspresi },
          t, (jarak.get(id) || 0) / 1.6 * Math.PI * 2, st.bergerak ? 1 : 0);
      const kor = st.interaksi ? F.koreksiInteraksi(st.interaksi, st.pos) : null;
      frame.pemeran[id] = {
        pos: { x: st.pos.x, y: st.pos.y, z: st.pos.z }, hadap: st.hadap,
        anim: st.anim, postur: st.postur, gesture: st.gesture, pose,
        kakiKiri: kaki(-1), kakiKanan: kaki(1),
        tanganKanan: kor && kor.tanganTarget
          ? { x: kor.tanganTarget.x, y: kor.tanganTarget.y, z: kor.tanganTarget.z }
          : { x: st.pos.x + 0.4, y: st.pos.y + 1.1, z: st.pos.z },
        cut: !!(sbl && d > 1.2),
      };
    }
    const daftarPisah = Object.entries(frame.pemeran).map(([id, k]) => ({
      id, x: k.pos.x, z: k.pos.z, y: k.pos.y, diam: k.anim !== 'jalan' && k.anim !== 'lari' }));
    for (const h of F.pisahAntarkarakter(daftarPisah)) {
      const k = frame.pemeran[h.id];
      const dx = h.x - k.pos.x, dz = h.z - k.pos.z;
      k.pos.x = h.x; k.pos.z = h.z;
      for (const sisi of ['kakiKiri', 'kakiKanan'])
        if (k[sisi]) { k[sisi].x += dx; k[sisi].z += dz; }
    }
    frames.push(frame);
  }
  const penghalang = penghalangAwal;
  hasilValidator = F.validasiTimeline(frames, { permukaan, penghalang, interaksi });
  tampilkanValidator();
  return hasilValidator;
}
function tampilkanValidator() {
  const wadah = $('hasilValidator'); if (!wadah) return;
  if (!hasilValidator.length) {
    wadah.innerHTML = '<p class="kecil">✅ Validator: tidak ada masalah fisik.</p>';
    return;
  }
  wadah.innerHTML = '';
  const ringkas = document.createElement('p');
  ringkas.className = 'kecil';
  ringkas.textContent = `⚠ ${hasilValidator.length} masalah fisik:`;
  wadah.appendChild(ringkas);
  for (const m of hasilValidator.slice(0, 60)) {
    const b = document.createElement('button');
    b.style.cssText = 'display:block;width:100%;text-align:left;margin-bottom:4px;' +
      'font-weight:500;font-size:12px;min-height:28px';
    b.textContent = `${fmt(m.mulai)} · ${m.jenis} (${m.keparahan}) — ${m.pesan}`;
    b.title = 'Lompat ke frame bermasalah';
    b.onclick = () => { pause(); hentiKatalog();
      tSekarang = Math.min(totalDurasi, m.mulai); gambarFrame(tSekarang); };
    wadah.appendChild(b);
  }
}
// Auto-fix aman: hanya perbaikan yang mempertahankan maksud gerakan —
// teleport jadi jalan, durasi gerak disamakan kecepatan manusia,
// y melayang diturunkan ke permukaan. Sisanya dilaporkan manual.
function autoFixValidator() {
  if (!hasilValidator.length) jalankanValidator();
  let diperbaiki = 0;
  for (const m of hasilValidator) {
    const { i } = adeganPada(Math.min(totalDurasi - 0.01, m.mulai));
    const a = naskah.adegan[i];
    for (const aksi of a.aksi || []) {
      if (aksi.pemeran !== m.pemeran) continue;
      if (m.jenis === 'teleport' && aksi.posisi && !aksi.ke) {
        aksi.ke = aksi.posisi; delete aksi.posisi;
        aksi.durasi = Math.max(0.6, m.autofix.durasi || 1.5);
        if (!aksi.animasi) aksi.animasi = 'jalan';
        diperbaiki++;
      } else if ((m.jenis === 'floating' || m.jenis === 'floor-penetration') &&
          aksi.y !== undefined) {
        aksi.y = m.autofix.y; diperbaiki++;
      } else if (m.jenis === 'root-motion-mismatch' && aksi.ke) {
        const dari = posisiPemeranDasar(m.pemeran, adeganMulai[i] + (aksi.mulai || 0));
        if (dari) {
          const jarak = Math.hypot(aksi.ke[0] - dari.x, aksi.ke[1] - dari.z);
          aksi.durasi = Math.max(0.4, jarak / (aksi.animasi === 'lari' ? 3.4 : 1.55));
          diperbaiki++;
        }
      }
    }
  }
  if (diperbaiki) {
    $('editor').value = JSON.stringify(naskah, null, 2);
    resetFisik(); gambarFrame(tSekarang); jalankanValidator();
    status(`Auto-fix: ${diperbaiki} perbaikan aman diterapkan. Sisa masalah: ${hasilValidator.length}.`);
  } else status('Auto-fix: tidak ada perbaikan aman otomatis; sisanya perlu keputusan manual.');
  return diperbaiki;
}


// ---------- pengaturan terpusat: Simple / Advanced / reset ----------
// Satu sumber default: ui/modul/pengaturan.js. UI dan runtime membaca
// nilai yang sama; perubahan langsung diterapkan ke pratinjau (live
// preview) lewat elemen panel yang sudah terhubung ke runtime.
// Reset TIDAK menghapus naskah, scene, skin, background, audio/cache,
// aset impor, proyek, maupun kunci ElevenLabs.
let modePengaturan = 'simple';
const GRUP_TEKNIS = ['Format video', 'Dunia', 'Cinematic', 'Camera director',
  'Motion curve', 'Fisik, QC & Developer Tools', 'Katalog gesture & wajah',
  'Suara & teks'];
function grupPanel() {
  // kelompokkan anak panel per judul h2
  const grup = []; let kini = null;
  for (const el of $('panel').children) {
    if (el.tagName === 'H2') { kini = { judul: el.textContent.trim(), elemen: [el] }; grup.push(kini); }
    else if (kini) kini.elemen.push(el);
  }
  return grup;
}
function terapkanModePengaturan() {
  document.querySelectorAll('#modePengaturan button').forEach(b =>
    b.classList.toggle('on', b.dataset.v === modePengaturan));
  const adv = modePengaturan === 'advanced';
  $('pengaturanSimple').style.display = adv ? 'none' : '';
  $('pengaturanAdvanced').style.display = adv ? '' : 'none';
  for (const g of grupPanel())
    if (GRUP_TEKNIS.includes(g.judul))
      g.elemen.forEach(el => el.style.display = adv ? '' : 'none');
}
function nilaiElemen(el) {
  if (!el) return undefined;
  if (el.type === 'checkbox') return el.checked;
  if (el.type === 'range' || el.type === 'number') return +el.value;
  return el.value;
}
function aturElemenDariPengaturan(id, nilai, picu) {
  const reg = pengaturan.registry.find(r => r.id === id);
  if (!reg || !reg.el) return;
  if (id === 'rasio') {
    document.querySelectorAll('#rasio button').forEach(b =>
      b.classList.toggle('on', b.dataset.v === nilai));
    if (picu && naskah) ubahDariPanel();
    return;
  }
  const el = $(reg.el); if (!el) return;
  if (el.type === 'checkbox') el.checked = !!nilai;
  else el.value = nilai;
  if (picu) {
    el.dispatchEvent(new Event(el.type === 'range' ? 'input' : 'change',
      { bubbles: true }));
    if (el.type === 'range') el.dispatchEvent(new Event('change', { bubbles: true }));
  }
}
function segarkanIndikatorPengaturan() {
  if (!pengaturan) return;
  for (const reg of pengaturan.registry) {
    const badge = document.querySelector(`[data-badge="${reg.id}"]`);
    if (badge) {
      const custom = pengaturan.status(reg.id) === 'custom';
      badge.textContent = custom ? 'Kustom' : 'Bawaan';
      badge.className = 'badge' + (custom ? ' custom' : '');
    }
  }
  // nilai Simple mengikuti pengaturan
  document.querySelectorAll('[data-simple-grup]').forEach(sel => {
    const grup = pengaturan.grupSimple.find(g => g.id === sel.dataset.simpleGrup);
    if (grup && grup.pengaturan) sel.value = pengaturan.nilai(grup.pengaturan);
  });
  document.querySelectorAll('[data-simple-kontrol]').forEach(el => {
    const v = pengaturan.nilai(el.dataset.simpleKontrol);
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
  });
}
function statusPengaturanTeks(teks) {
  const el = $('statusPengaturan'); if (el) el.textContent = teks;
}
function bangunPengaturanSimple() {
  const wadah = $('pengaturanSimple');
  if (!wadah || !pengaturan) return;
  wadah.innerHTML = '';
  for (const grup of pengaturan.grupSimple) {
    const judul = document.createElement('div');
    judul.className = 'katalog-judul'; judul.textContent = grup.nama;
    const desc = document.createElement('p');
    desc.className = 'desc'; desc.textContent = grup.deskripsi;
    wadah.append(judul, desc);
    if (grup.jenis === 'pilihan') {
      const baris = document.createElement('div'); baris.className = 'baris';
      const sel = document.createElement('select');
      sel.dataset.simpleGrup = grup.id; sel.style.flex = '1';
      for (const p of grup.pilihan) {
        const o = document.createElement('option');
        o.value = p.id; o.textContent = p.label; o.title = p.deskripsi;
        sel.appendChild(o);
      }
      sel.value = pengaturan.nilai(grup.pengaturan);
      const info = document.createElement('p'); info.className = 'desc';
      const perbaruiInfo = () => {
        const p = grup.pilihan.find(x => x.id === sel.value);
        info.textContent = p ? p.deskripsi : '';
      };
      perbaruiInfo();
      sel.onchange = () => {
        const hasil = pengaturan.terapkanPresetSimple(grup.id, sel.value);
        for (const id of hasil.berubah)
          aturElemenDariPengaturan(id, pengaturan.nilai(id), true);
        perbaruiInfo(); segarkanIndikatorPengaturan(); gambarFrame(tSekarang);
        statusPengaturanTeks('✔ Diterapkan: ' + grup.nama + ' = ' +
          sel.options[sel.selectedIndex].textContent +
          (hasil.perluReload ? ' (sebagian perlu muat ulang adegan)' : ''));
      };
      baris.appendChild(sel); wadah.append(baris, info);
    } else {
      for (const id of grup.kontrol) {
        const reg = pengaturan.registry.find(r => r.id === id);
        if (!reg) continue;
        const baris = document.createElement('div'); baris.className = 'baris';
        const label = document.createElement('label');
        label.textContent = reg.nama; label.title = reg.deskripsi;
        let kontrol;
        if (reg.tipe === 'centang') {
          kontrol = document.createElement('input'); kontrol.type = 'checkbox';
          kontrol.checked = !!pengaturan.nilai(id);
          kontrol.onchange = () => {
            pengaturan.atur(id, kontrol.checked);
            segarkanIndikatorPengaturan(); gambarFrame(tSekarang);
            statusPengaturanTeks('✔ Diterapkan: ' + reg.nama + ' ' +
              (kontrol.checked ? 'aktif' : 'mati'));
          };
          const bungkus = document.createElement('label');
          bungkus.className = 'check'; bungkus.append(kontrol,
            document.createTextNode(reg.nama));
          wadah.appendChild(bungkus);
          continue;
        }
        kontrol = document.createElement('input');
        kontrol.type = 'range'; kontrol.min = reg.min; kontrol.max = reg.max;
        kontrol.step = reg.step || 0.05; kontrol.value = pengaturan.nilai(id);
        kontrol.dataset.simpleKontrol = id;
        kontrol.oninput = () => {
          pengaturan.atur(id, +kontrol.value);
          aturElemenDariPengaturan(id, +kontrol.value, true);
          segarkanIndikatorPengaturan();
        };
        baris.append(label, kontrol); wadah.appendChild(baris);
      }
    }
  }
}
function anotasiPengaturanAdvanced() {
  if (!pengaturan) return;
  for (const reg of pengaturan.registry) {
    if (!reg.el || reg.el === 'rasio') continue;
    const el = $(reg.el); if (!el) continue;
    const baris = el.closest('.baris') || el.closest('.check') || el.parentElement;
    if (!baris || baris.querySelector(`[data-badge="${reg.id}"]`)) continue;
    const badge = document.createElement('span');
    badge.dataset.badge = reg.id; badge.className = 'badge';
    baris.appendChild(badge);
    const desc = document.createElement('p');
    desc.className = 'desc';
    desc.textContent = reg.deskripsi + ' Bawaan: ' + reg.default +
      '. Dampak: ' + reg.dampak +
      (reg.kebutuhan === 'reload' ? ' (perlu muat ulang adegan)' : '');
    baris.after(desc);
    el.title = reg.nama + ' — ' + reg.deskripsi;
  }
  const wadahReset = $('resetKategori');
  if (wadahReset && !wadahReset.children.length) {
    const labelKat = { kamera: 'Kamera', animasi: 'Animasi', audio: 'Audio',
      visual: 'Visual', performa: 'Performa', fisika: 'Fisika' };
    for (const kat of pengaturan.registry
        .map(r => r.kategori).filter((v, i, a) => a.indexOf(v) === i)) {
      const b = document.createElement('button');
      b.textContent = '↺ ' + (labelKat[kat] || kat);
      b.onclick = () => resetPengaturanKategori(kat);
      wadahReset.appendChild(b);
    }
  }
}
function terapkanNilaiPengaturan(daftarId, picu) {
  for (const id of daftarId)
    aturElemenDariPengaturan(id, pengaturan.nilai(id), picu);
  segarkanIndikatorPengaturan();
}
const PENGATURAN_MILIK_NASKAH = new Set(['rasio', 'resolusi', 'fps',
  'panggung', 'waktu', 'cuaca', 'figuran', 'gayaKarakter', 'musik']);
function resetPengaturanKategori(kat) {
  if (!pengaturan) return;
  const hasil = pengaturan.resetKategori(kat);
  terapkanNilaiPengaturan(hasil.berubah
    .filter(id => !PENGATURAN_MILIK_NASKAH.has(id)), true);
  if (typeof sinkronPanel === 'function') sinkronPanel();
  if (kat === 'audio') { elSetelan.pemetaan = {}; elSimpanSetelan(); elSegarkanPanel(); }
  gambarFrame(tSekarang);
  statusPengaturanTeks('✔ Pengaturan ' + kat + ' dikembalikan ke bawaan (' +
    hasil.berubah.length + ' berubah). Naskah & aset tidak disentuh.');
}
function resetPengaturanSemua() {
  if (!pengaturan) return;
  const hasil = pengaturan.resetSemua();
  // semua default diterapkan ke UI+runtime; kunci ElevenLabs, cache
  // suara, naskah, scene, skin, aset, proyek TIDAK dihapus.
  terapkanNilaiPengaturan(pengaturan.registry.map(r => r.id)
    .filter(id => !PENGATURAN_MILIK_NASKAH.has(id)), true);
  if (typeof sinkronPanel === 'function') sinkronPanel();
  elSetelan.pemetaan = {}; elSimpanSetelan(); elSegarkanPanel();
  gambarFrame(tSekarang);
  statusPengaturanTeks('✔ Semua pengaturan kembali ke bawaan Maker (' +
    hasil.berubah.length + ' berubah). Naskah, aset, cache suara, dan ' +
    'kunci ElevenLabs tidak dihapus.');
}
{ // wiring pengaturan
  document.querySelectorAll('#modePengaturan button').forEach(b => {
    b.onclick = () => { modePengaturan = b.dataset.v; terapkanModePengaturan(); };
  });
  const cari = $('cariPengaturan');
  if (cari) cari.oninput = () => {
    const wadah = $('hasilCari'); wadah.innerHTML = '';
    const teks = cari.value.trim();
    if (!teks || !pengaturan) return;
    for (const reg of pengaturan.cari(teks).slice(0, 14)) {
      const b = document.createElement('button');
      b.textContent = reg.nama;
      b.title = reg.deskripsi + ' (bawaan: ' + reg.default + ')';
      b.onclick = () => {
        modePengaturan = 'advanced'; terapkanModePengaturan();
        const el = reg.el && $(reg.el);
        if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus && el.focus(); }
        statusPengaturanTeks(reg.nama + ' — ' + reg.deskripsi +
          ' Nilai kini: ' + pengaturan.nilai(reg.id) +
          ', bawaan: ' + reg.default + '.');
      };
      wadah.appendChild(b);
    }
    if (!wadah.children.length)
      wadah.innerHTML = '<span class="kecil">Tidak ketemu. Coba: kamera, tangan, suara, hujan, FPS.</span>';
  };
  const btnReset = $('btnResetSemua');
  if (btnReset) btnReset.onclick = () =>
    { $('modalReset').style.display = 'flex'; };
  const btnBatal = $('btnResetBatal');
  if (btnBatal) btnBatal.onclick = () =>
    { $('modalReset').style.display = 'none'; };
  const btnSekarang = $('btnResetSekarang');
  if (btnSekarang) btnSekarang.onclick = () => {
    $('modalReset').style.display = 'none';
    resetPengaturanSemua();
  };
  // sinkron elemen panel -> pengaturan terpusat (indikator Kustom/Bawaan)
  if (pengaturan) {
    const perElemen = new Map(pengaturan.registry
      .filter(r => r.el).map(r => [r.el, r.id]));
    $('panel').addEventListener('change', e => {
      const id = perElemen.get(e.target.id);
      if (id) { pengaturan.atur(id, nilaiElemen(e.target));
        segarkanIndikatorPengaturan(); }
    });
    $('panel').addEventListener('input', e => {
      const id = perElemen.get(e.target.id);
      if (id && e.target.type === 'range') {
        pengaturan.atur(id, +e.target.value); segarkanIndikatorPengaturan(); }
    });
  }
}
let pengaturanSiap = false;
function bangunPresetRender() {
  if ($('presetRender') || !$('modeRender')) return;
  const baris = document.createElement('div');
  baris.className = 'baris';
  const label = document.createElement('label');
  label.textContent = 'Preset render';
  const sel = document.createElement('select');
  sel.id = 'presetRender';
  for (const [v, teks] of [['cepat', 'Cepat (JPEG 0,85, bayangan 2 frame, tanpa grain)'],
      ['seimbang', 'Seimbang (bawaan, sama seperti sebelumnya)'],
      ['tajam', 'Tajam (JPEG 0,96, paling lambat)']]) {
    const o = document.createElement('option');
    o.value = v; o.textContent = teks; sel.appendChild(o);
  }
  sel.value = presetRender();
  sel.onchange = () => {
    if (pengaturan) pengaturan.atur('presetRender', sel.value);
    status('Preset render: ' + sel.options[sel.selectedIndex].textContent);
  };
  baris.append(label, sel);
  $('modeRender').closest('.baris').after(baris);
}
function initPengaturan() {
  bangunPresetRender();
  if (!pengaturan || pengaturanSiap) return;
  pengaturanSiap = true;
  bangunPengaturanSimple();
  anotasiPengaturanAdvanced();
  terapkanModePengaturan();
  // terapkan hanya nilai KUSTOM tersimpan (default tidak menimpa naskah)
  const custom = pengaturan.registry
    .filter(r => pengaturan.status(r.id) === 'custom').map(r => r.id);
  terapkanNilaiPengaturan(custom, true);
  segarkanIndikatorPengaturan();
  if (custom.length) statusPengaturanTeks(custom.length +
    ' pengaturan kustom dimuat dari sesi sebelumnya.');
}


// ---------- transport ----------
let rafId = null, tDinding = 0;
function putar() {
  hentiKatalog();
  if (main) return pause();
  if (!naskah || !totalDurasi) { status('Belum ada naskah untuk diputar.'); return; }
  // Play di ujung timeline = putar ulang dari awal, bukan diam.
  if (tSekarang >= totalDurasi - 0.01) { tSekarang = 0; narasiTerakhir = -1; }
  main = true; $('btnMain').textContent = '⏸ Jeda';
  status('Memutar pratinjau…');
  tDinding = performance.now() - tSekarang * 1000 / kecepatanQC;
  adeganSuaraTerakhir = -1; elTerpicu.clear(); pastikanSuara();
  const langkah = now => {
    if (!main) return;
    try {
      tSekarang = (now - tDinding) / 1000 * kecepatanQC;
      if (tSekarang >= totalDurasi) { tSekarang = totalDurasi; gambarFrame(tSekarang); return pause(true); }
      const { i, a } = adeganPada(tSekarang);
      if (i !== narasiTerakhir) { narasiTerakhir = i; if (a.narasi) ucapNarasi(a.narasi); }
      gambarFrame(tSekarang, 1 / 60);
    } catch (e) {
      // Error frame tidak boleh membekukan Play tanpa pesan.
      console.error('Play berhenti:', e);
      pause();
      status('⚠ Pratinjau berhenti karena error: ' + e.message +
        ' — seret timeline untuk memeriksa frame, atau terapkan ulang naskahnya.');
      return;
    }
    rafId = requestAnimationFrame(langkah);
  };
  rafId = requestAnimationFrame(langkah);
}
function pause(selesai) {
  main = false; elTerpicu.clear(); $('btnMain').textContent = '▶ Putar';
  cancelAnimationFrame(rafId); hentiMusikPreview();
  if (mesinSuara) mesinSuara.berhentiSemua(); adeganSuaraTerakhir = -1;
  if (window.speechSynthesis) speechSynthesis.cancel();
  if (selesai) status('Pratinjau selesai.');
}
$('btnMain').onclick = putar;
$('btnAwal').onclick = () => { pause(); tSekarang = 0; narasiTerakhir = -1; gambarFrame(0); };
$('seek').oninput = e => { hentiKatalog(); pause(); elTerpicu.clear(); tSekarang = e.target.value / 1000 * totalDurasi; narasiTerakhir = -1; gambarFrame(tSekarang); };

// ---------- render ----------
function progres(p, teks) {
  $('progres').style.display = p === null ? 'none' : 'block';
  if (p !== null) $('progres').firstElementChild.style.width = Math.round(p * 100) + '%';
  if (teks) status(teks);
}
async function render() {
  if (renderAktif || !naskah) return;
  const belum = elDialogBelumDigenerate();
  if (belum > 0 && !confirm(belum + ' baris dialog ElevenLabs belum digenerate. ' +
      'Render tetap jalan dengan subtitle saja untuk baris itu. Lanjut render?')) return;
  pause(); renderAktif = true; batalRender = false;
  $('btnRender').disabled = true; $('btnBatal').disabled = false;
  try {
    if ($('modeRender').value === 'kualitas') await renderKualitas();
    else await renderCepat();
  } catch (e) {
    status('Render gagal: ' + e.message + ' — coba Mode Cepat.');
  } finally {
    renderAktif = false; $('btnRender').disabled = false; $('btnBatal').disabled = true;
    progres(null); gambarFrame(tSekarang);
  }
}
$('btnRender').onclick = render;
$('btnBatal').onclick = () => { batalRender = true; };

// Preset render Kualitas. 'seimbang' = persis perilaku lama (JPEG 0,92,
// bayangan tiap frame, grain+motion blur sesuai panel). 'cepat' menukar
// sedikit ketajaman demi kecepatan secara eksplisit; 'tajam' JPEG 0,96.
const PRESET_RENDER = {
  cepat: { jpeg: 0.85, bayanganTiap: 2, ringan: true },
  seimbang: { jpeg: 0.92, bayanganTiap: 1, ringan: false },
  tajam: { jpeg: 0.96, bayanganTiap: 1, ringan: false },
};
function presetRender() {
  const v = (pengaturan && pengaturan.nilai('presetRender')) ||
    ($('presetRender') && $('presetRender').value) || 'seimbang';
  return PRESET_RENDER[v] ? v : 'seimbang';
}
// Encode satu frame ke base64 JPEG tanpa memblokir thread utama:
// toBlob mengambil snapshot canvas saat dipanggil lalu meng-encode async,
// FileReader mengubah blob jadi data-URL (base64 native) juga async.
// Jalur Tauri simpan_frame tetap menerima string base64 yang sama persis.
function encodeFrameJpeg(kualitas) {
  return new Promise((resolve, reject) => {
    const cadangan = () => {
      try { resolve(layar.toDataURL('image/jpeg', kualitas).split(',')[1]); }
      catch (e) { reject(e); }
    };
    if (!layar.toBlob) return cadangan();
    layar.toBlob(blob => {
      if (!blob) return cadangan();
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result).split(',')[1]);
      fr.onerror = () => reject(fr.error || new Error('gagal membaca frame'));
      fr.readAsDataURL(blob);
    }, 'image/jpeg', kualitas);
  });
}
async function renderKualitas() {
  if (!tauri) throw new Error('Mode Kualitas hanya di aplikasi desktop. Di browser pakai Mode Cepat.');
  const fps = +$('fps').value, totalFrame = Math.ceil(totalDurasi * fps);
  const preset = PRESET_RENDER[presetRender()];
  const folder = await tauri('siapkan_folder_render', { folder: $('folderHasil').value || null, judul: naskah.judul });
  const t0 = performance.now();
  // Pipeline terbatas: encode + kirim frame f berjalan di latar selagi
  // frame f+1 digambar (maks 3 frame dalam penerbangan = backpressure,
  // memori tetap kecil). Dulu: gambar -> toDataURL sinkron -> tunggu
  // invoke selesai, semua serial di thread utama.
  const MAKS_TERBANG = 3;
  const antre = [];
  let gagal = null;
  const shadowAutoLama = renderer.shadowMap.autoUpdate;
  if (preset.bayanganTiap > 1) renderer.shadowMap.autoUpdate = false;
  renderRingan = preset.ringan;
  try {
    for (let f = 0; f < totalFrame; f++) {
      if (batalRender) throw new Error('Dibatalkan user');
      if (gagal) throw gagal;
      if (preset.bayanganTiap > 1 && f % preset.bayanganTiap === 0)
        renderer.shadowMap.needsUpdate = true;
      gambarFrame(f / fps, 1 / fps);
      const indeks = f;
      antre.push(encodeFrameJpeg(preset.jpeg)
        .then(data => tauri('simpan_frame', { folder, indeks, data }))
        .catch(e => { if (!gagal) gagal = e; }));
      if (antre.length >= MAKS_TERBANG) await antre.shift();
      if (f % 5 === 0) {
        const p = f / totalFrame, sisa = (performance.now() - t0) / Math.max(1, f) * (totalFrame - f) / 1000;
        progres(p, `Render frame ${f}/${totalFrame} • sisa ±${Math.ceil(sisa)} detik`);
        await new Promise(r => setTimeout(r, 0));
      }
    }
    await Promise.all(antre);
    if (gagal) throw gagal;
  } finally {
    renderRingan = false;
    renderer.shadowMap.autoUpdate = shadowAutoLama;
    renderer.shadowMap.needsUpdate = true;
  }
  // audio campuran sebagai WAV: musik + dialog ElevenLabs + ambience + SFX
  progres(0.97, 'Membuat audio campuran (musik, dialog, ambience, SFX)…');
  let audioWav = null;
  try { audioWav = await buatWavCampuran(); }
  catch (e) { status('Audio campuran gagal (' + e.message + ') — render video saja.'); }
  progres(0.99, 'Menggabungkan jadi MP4 dengan ffmpeg…');
  const hasil = await tauri('encode_mp4', { folder, fps, audioWav });
  progres(1, 'Selesai! ' + hasil);
  status('✅ MP4 jadi: ' + hasil);
}
// WAV campuran render Kualitas: musik (ducking saat dialog) + dialog
// ElevenLabs di posisi waktunya + ambience per lokasi + langkah kaki/SFX
// dari gerakan sebenarnya. Semua offline, deterministik.
async function buatWavCampuran() {
  const sr = 44100, off = new OfflineAudioContext(2, Math.ceil(sr * totalDurasi), sr);
  const master = off.createGain();
  master.gain.value = +($('volMaster')?.value ?? 0.9);
  master.connect(off.destination);
  const musikGain = off.createGain(); musikGain.connect(master);
  if ($('musik').value !== 'tanpa') jadwalMusikNaskah(off, musikGain, 0);
  // dialog ElevenLabs + ducking musik
  const baris = elSetelan.aktif === false ? [] : elBarisDialog();
  for (const b of baris) {
    const audio = elAudio.get(b.kunci);
    if (!audio) continue;
    const src = off.createBufferSource(); src.buffer = audio.buffer;
    const g = off.createGain(); g.gain.value = +$('volNarasi').value;
    let tujuan = g;
    if (off.createStereoPanner) {
      const pan = off.createStereoPanner();
      const pos = posisiPemeranDasar(b.pemeran, b.mulaiAbs);
      pan.pan.value = jepit((pos ? pos.x : 0) / 7, -0.7, 0.7);
      g.connect(pan); pan.connect(master);
    } else g.connect(master);
    src.connect(tujuan === g ? g : tujuan);
    src.start(b.mulaiAbs);
    const t0 = Math.max(0, b.mulaiAbs - 0.06), t1 = b.mulaiAbs + audio.durasi;
    musikGain.gain.setValueAtTime(1, t0);
    musikGain.gain.linearRampToValueAtTime(0.3, b.mulaiAbs + 0.08);
    musikGain.gain.setValueAtTime(0.3, Math.max(b.mulaiAbs + 0.08, t1 - 0.05));
    musikGain.gain.linearRampToValueAtTime(1, Math.min(totalDurasi, t1 + 0.35));
  }
  // ambience: bed derau terfilter per adegan (lokasi/cuaca), fade halus
  const volAmb = +($('volAmbience')?.value ?? 0.6);
  if (volAmb > 0) {
    const nNoise = sr * 2, bufNoise = off.createBuffer(1, nNoise, sr);
    const dn = bufNoise.getChannelData(0); let cokelat = 0;
    for (let i = 0; i < nNoise; i++) {
      const putih = Math.sin(i * 127.1) * 43758.5 % 1;
      cokelat = (cokelat + 0.02 * putih) / 1.02; dn[i] = cokelat * 3.5;
    }
    for (let i = 0; i < naskah.adegan.length; i++) {
      const suasana = suasanaAdegan(i);
      const src = off.createBufferSource();
      src.buffer = bufNoise; src.loop = true;
      const f = off.createBiquadFilter(); f.type = 'lowpass';
      const bedLokasi = { 'dalam-rumah': [320, 0.024], 'warung-kopi': [520, 0.032],
        'bengkel': [420, 0.04], 'minimarket': [700, 0.026], 'lapangan': [520, 0.034],
        'puskesmas': [340, 0.014], 'balai-desa': [460, 0.028], 'mushola': [260, 0.016],
        'pos-ronda': [300, 0.022] }[suasana.panggung] || [480, 0.028];
      f.frequency.value = suasana.cuaca === 'hujan' ? 2400 : bedLokasi[0];
      const g = off.createGain();
      const dasar = (suasana.cuaca === 'hujan' ? 0.075 : bedLokasi[1]) * volAmb;
      const mulai = adeganMulai[i], akhir = mulai + naskah.adegan[i].durasi;
      g.gain.setValueAtTime(0.0001, mulai);
      g.gain.linearRampToValueAtTime(dasar, Math.min(akhir, mulai + 0.8));
      g.gain.setValueAtTime(dasar, Math.max(mulai, akhir - 0.8));
      g.gain.linearRampToValueAtTime(0.0001, akhir);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(mulai); src.stop(akhir + 0.05);
    }
  }
  // langkah kaki + kejadian gesture dari gerakan sebenarnya (offline)
  if (window.Suara) {
    let jamVirtual = 0;
    const S = window.Suara.buatSuara({ audioContext: off,
      sekarang: () => jamVirtual,
      volume: { master: +($('volMaster')?.value ?? 0.9),
        sfx: +($('volSfx')?.value ?? 0.8), ambience: 0, musik: 0 } });
    const jarak = new Map(), gestureLalu = new Map();
    for (let t = 0; t < totalDurasi; t += 0.1) {
      const { i } = adeganPada(t), suasana = suasanaAdegan(i);
      for (const id of pemeran.keys()) {
        const st = posisiPemeran(id, t);
        if (!st) continue;
        const lalu = jarak.get(id) || { x: st.pos.x, z: st.pos.z, total: 0, n: 0 };
        const d = Math.hypot(st.pos.x - lalu.x, st.pos.z - lalu.z);
        if (d < 1.2) lalu.total += d;
        lalu.x = st.pos.x; lalu.z = st.pos.z;
        const stride = st.anim === 'lari' ? 1.4 : 0.8;
        const n = Math.floor(lalu.total / stride);
        jamVirtual = t * 1000;
        if (st.bergerak && n !== lalu.n) {
          lalu.n = n;
          S.langkah(PERMUKAAN_PANGGUNG[suasana.panggung] || 'tanah',
            { x: st.pos.x, y: st.pos.y, z: st.pos.z },
            st.anim === 'lari' ? 3.4 : 1.55, { sumber: id, tunda: t });
        }
        jarak.set(id, lalu);
        if (st.gesture && gestureLalu.get(id) !== st.gesture + '@' +
            Math.round((t - (st.gestureT || 0)) * 10)) {
          gestureLalu.set(id, st.gesture + '@' + Math.round((t - (st.gestureT || 0)) * 10));
          const peta = { 'pegang-kentongan': 'kentongan', 'menyapu': 'sapu',
            'pegang-payung': 'payung', 'serahkan': 'gelas-meja',
            'jatuh-tersandung': 'jatuh' };
          if (peta[st.gesture]) S.kejadian(peta[st.gesture],
            { x: st.pos.x, y: st.pos.y + 1, z: st.pos.z }, { sumber: id, tunda: t });
        }
      }
    }
  }
  const buf = await off.startRendering();
  const wav = bufferKeWav(buf);
  let bin = ''; const bytes = new Uint8Array(wav);
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return btoa(bin);
}
function bufferKeWav(buf) {
  const ch = Math.min(2, buf.numberOfChannels), sr = buf.sampleRate, n = buf.length;
  const out = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const tulis = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  tulis(0, 'RIFF'); out.setUint32(4, 36 + n * ch * 2, true); tulis(8, 'WAVEfmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
  out.setUint32(24, sr, true); out.setUint32(28, sr * ch * 2, true);
  out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); tulis(36, 'data');
  out.setUint32(40, n * ch * 2, true);
  const data = []; for (let c = 0; c < ch; c++) data.push(buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
    out.setInt16(o, jepit(data[c][i], -1, 1) * 32767, true); o += 2;
  }
  return out.buffer;
}
async function renderCepat() {
  const fps = +$('fps').value;
  const stream = layar.captureStream(fps);
  audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
  // Rekam campuran penuh: master mesin suara (musik mood + ambience +
  // langkah/SFX + dialog ElevenLabs) disalurkan ke MediaRecorder.
  const S = pastikanSuara();
  let dest = null;
  if (S) {
    dest = audioCtx.createMediaStreamDestination();
    S.aturTujuanTambahan(dest);
    dest.stream.getAudioTracks().forEach(tr => stream.addTrack(tr));
  } else if ($('musik').value !== 'tanpa') {
    dest = audioCtx.createMediaStreamDestination();
    jadwalMusikNaskah(audioCtx, dest, 0);
    dest.stream.getAudioTracks().forEach(tr => stream.addTrack(tr));
  }
  const mime = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
  if (!mime) throw new Error('MediaRecorder tidak didukung perangkat ini');
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
  const potongan = []; rec.ondataavailable = e => potongan.push(e.data);
  const selesai = new Promise(r => rec.onstop = r);
  rec.start(250);
  main = true; adeganSuaraTerakhir = -1; elTerpicu.clear();
  const t0 = performance.now();
  await new Promise(resolve => {
    const langkah = now => {
      const t = (now - t0) / 1000;
      if (batalRender || t >= totalDurasi) return resolve();
      gambarFrame(t, 1 / 60);
      progres(t / totalDurasi, `Merekam ${fmt(t)} / ${fmt(totalDurasi)}`);
      requestAnimationFrame(langkah);
    };
    requestAnimationFrame(langkah);
  });
  rec.stop(); await selesai;
  main = false;
  if (S) { S.aturTujuanTambahan(null); S.berhentiSemua(); }
  if (batalRender) throw new Error('Dibatalkan user');
  const blob = new Blob(potongan, { type: mime.split(';')[0] });
  const ext = mime.includes('mp4') ? 'mp4' : 'webm';
  const nama = naskah.judul.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') + '.' + ext;
  if (tauri) {
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = ''; for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 8192));
    const hasil = await tauri('simpan_video', { folder: $('folderHasil').value || null, nama, data: btoa(bin) });
    status('✅ Video jadi: ' + hasil);
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = nama; a.click();
    status('✅ Video diunduh: ' + nama);
  }
}

// ---------- panel ----------
function sinkronPanel() {
  $('judul').value = naskah.judul;
  document.querySelectorAll('#rasio button').forEach(b => b.classList.toggle('on', b.dataset.v === naskah.rasio));
  $('resolusi').value = naskah.resolusi; $('fps').value = naskah.fps;
  $('panggung').value = naskah.panggung; $('waktuHari').value = naskah.waktu;
  $('cuaca').value = naskah.cuaca; $('gaya').value = naskah.gayaKarakter;
  $('musik').value = (naskah.musik && naskah.musik.jenis) || 'ceria';
  $('volMusik').value = (naskah.musik && naskah.musik.volume) ?? 0.5;
  $('figuranOn').checked = naskah.figuran !== false;
}
async function ubahDariPanel() {
  naskah.judul = $('judul').value;
  naskah.rasio = document.querySelector('#rasio button.on')?.dataset.v || '9:16';
  naskah.resolusi = +$('resolusi').value; naskah.fps = +$('fps').value;
  naskah.panggung = $('panggung').value; naskah.waktu = $('waktuHari').value;
  naskah.cuaca = $('cuaca').value; naskah.gayaKarakter = $('gaya').value;
  naskah.musik = { jenis: $('musik').value, volume: +$('volMusik').value };
  naskah.figuran = $('figuranOn').checked;
  $('editor').value = JSON.stringify(naskah, null, 2);
  await bangunDunia(); gambarFrame(tSekarang);
}
document.querySelectorAll('#rasio button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#rasio button').forEach(x => x.classList.remove('on'));
  b.classList.add('on'); ubahDariPanel();
});
['judul', 'resolusi', 'fps', 'panggung', 'waktuHari', 'cuaca', 'gaya', 'musik', 'figuranOn'].forEach(id => $(id).onchange = ubahDariPanel);
$('bayangan').onchange = () => { terapkanBayangan(); gambarFrame(tSekarang); };
['cineTotal','cineGerak','cineHalus','cineDof','cineGrain','cineBlur','cinePartikel','cineCahaya','kecKamera',
 'cineHandheld','cineVolumetrik','cineKabut','cineAngin']
  .forEach(id => { const el = $(id); if (el) el.oninput = () => gambarFrame(tSekarang); });
['kurvaAwal', 'kurvaAkhir'].forEach(id => { const el = $(id);
  if (el) el.oninput = () => { gambarKurva(); gambarFrame(tSekarang); }; });
{ const el = $('cineMood'); if (el) el.onchange = () => gambarFrame(tSekarang); }
{ const el = $('presetCinematic');
  if (el) el.onchange = () => terapkanPresetCinematic(el.value); }
{ // seret titik kontrol kurva langsung di kanvas
  const cv = $('kurvaCanvas');
  if (cv) {
    let seret = null;
    const posisi = e => { const r = cv.getBoundingClientRect();
      return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
    cv.onpointerdown = e => { const [x] = posisi(e);
      seret = Math.abs(x - cine('kurvaAwal', 0.35)) < Math.abs(x - cine('kurvaAkhir', 0.65))
        ? 'kurvaAwal' : 'kurvaAkhir'; cv.setPointerCapture(e.pointerId); };
    cv.onpointermove = e => { if (!seret) return; const [x] = posisi(e);
      $(seret).value = jepit(x, 0, 1); gambarKurva(); gambarFrame(tSekarang); };
    cv.onpointerup = () => { seret = null; };
  }
}
$('subtitleOn').onchange = $('ukuranTeks').oninput = () => gambarFrame(tSekarang);

$('btnTerapkan').onclick = async () => {
  try { await terapkanNaskah(JSON.parse($('editor').value), true); }
  catch (e) { status('❌ Naskah tidak valid: ' + e.message); }
};
$('btnBuka').onclick = () => $('fileNaskah').click();
$('fileNaskah').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try { await terapkanNaskah(JSON.parse(await f.text())); }
  catch (err) { status('❌ Gagal membuka naskah: ' + err.message); }
};
$('btnSimpanNaskah').onclick = () => {
  const blob = new Blob([JSON.stringify(naskah, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = naskah.judul.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() + '.json';
  a.click();
};

// ---------- camera director & preset cinematic & kurva gerak ----------
function bangunDirector() {
  const wadah = $('director'); if (!wadah || !naskah) return;
  wadah.innerHTML = '';
  naskah.adegan.forEach((a, i) => {
    const shots = (a._kameraAsli || a.kamera).shots;
    const daftar = Array.isArray(shots) && shots.length
      ? shots.map(sh => ({ mulai: sh.mulai || 0,
          label: sh.preset || (a._kameraAsli || a.kamera).preset || 'mata' }))
      : [{ mulai: 0, label: (a._kameraAsli || a.kamera).preset || 'mata' }];
    daftar.forEach(sh => {
      const b = document.createElement('button');
      b.textContent = `${i + 1} · ${sh.label}`;
      b.title = 'Lompat ke shot ini';
      b.onclick = () => { pause(); hentiKatalog();
        tSekarang = adeganMulai[i] + sh.mulai + 0.01; gambarFrame(tSekarang); };
      wadah.appendChild(b);
    });
  });
}
const PRESET_CINEMATIC = {
  drama:   { cineTotal: 1, cineDof: 0.3, cineGrain: 0.18, cineBlur: 0.12, cinePartikel: 0.35, cineVolumetrik: 0.5, cineHandheld: 0.25, cineKabut: 0.5, cineMood: 'otomatis' },
  pagi:    { cineTotal: 1, cineDof: 0.22, cineGrain: 0.1, cineBlur: 0.08, cinePartikel: 0.5, cineVolumetrik: 0.9, cineHandheld: 0.2, cineKabut: 0.35, cineMood: 'pagi' },
  sedih:   { cineTotal: 1, cineDof: 0.42, cineGrain: 0.24, cineBlur: 0.16, cinePartikel: 0.25, cineVolumetrik: 0.3, cineHandheld: 0.12, cineKabut: 0.7, cineMood: 'sedih' },
  tegang:  { cineTotal: 1.1, cineDof: 0.38, cineGrain: 0.3, cineBlur: 0.1, cinePartikel: 0.2, cineVolumetrik: 0.25, cineHandheld: 0.55, cineKabut: 0.85, cineMood: 'tegang' },
  bersih:  { cineTotal: 0, cineDof: 0, cineGrain: 0, cineBlur: 0, cinePartikel: 0, cineVolumetrik: 0, cineHandheld: 0, cineKabut: 0, cineMood: 'netral' },
};
function terapkanPresetCinematic(nama) {
  const pr = PRESET_CINEMATIC[nama]; if (!pr) return;
  for (const [id, v] of Object.entries(pr)) { const el = $(id); if (el) el.value = v; }
  gambarFrame(tSekarang);
}
function gambarKurva() {
  const cv = $('kurvaCanvas'); if (!cv) return;
  const c = cv.getContext('2d'), W = cv.width, H = cv.height;
  c.clearRect(0, 0, W, H);
  c.strokeStyle = '#463829'; c.strokeRect(4.5, 4.5, W - 9, H - 9);
  c.beginPath();
  for (let i = 0; i <= 40; i++) {
    const x = 5 + (W - 10) * i / 40, y = H - 5 - (H - 10) * kurvaGerak(i / 40);
    i ? c.lineTo(x, y) : c.moveTo(x, y);
  }
  c.strokeStyle = '#ffb02e'; c.lineWidth = 2; c.stroke();
  const a = cine('kurvaAwal', 0.35), b = cine('kurvaAkhir', 0.65);
  c.fillStyle = '#2ea36b';
  for (const [x, y] of [[5 + (W - 10) * a, H - 5 - (H - 10) * a * 0.4],
                        [5 + (W - 10) * b, H - 5 - (H - 10) * (1 - (1 - b) * 0.4)]]) {
    c.beginPath(); c.arc(x, y, 4, 0, Math.PI * 2); c.fill();
  }
}
['fisikOn','vizCollider','vizKontak','vizCG','vizJejak','vizSendi'].forEach(id => {
  const el = $(id); if (el) el.onchange = () => gambarFrame(tSekarang);
});
document.querySelectorAll('#kecepatanQC button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#kecepatanQC button').forEach(x => x.classList.remove('on'));
  b.classList.add('on'); kecepatanQC = +b.dataset.v;
  if (main) { tDinding = performance.now() - tSekarang * 1000 / kecepatanQC; }
  status('Kecepatan QC ' + kecepatanQC + 'x');
});
{ const b = $('btnValidator'); if (b) b.onclick = () => {
  const h = jalankanValidator();
  status(h.length ? `Validator: ${h.length} masalah fisik (klik untuk lompat).`
    : 'Validator: tidak ada masalah fisik.'); }; }
{ const b = $('btnAutoFix'); if (b) b.onclick = autoFixValidator; }
window.__maker = { terapkanNaskah, gambarFrame, posisiPemeran, jalankanValidator, pengaturan,
  autoFixValidator, get hasilValidator() { return hasilValidator; }, grupViz,
  get naskah() { return naskah; }, get totalDurasi() { return totalDurasi; },
  get tSekarang() { return tSekarang; }, get main() { return main; }, putar, pause,
  setWaktu(t) { tSekarang = t; gambarFrame(t); },
  elAudio, elBarisDialog, elGenerateDialog, buatWavCampuran,
  renderKualitas, presetRender, PRESET_RENDER, encodeFrameJpeg,
  get elDaftarSuara() { return elDaftarSuara; } };

// ---------- mulai ----------
(async () => {
  const sel = $('panggung');
  for (const p of Panggung.DAFTAR) {
    const o = document.createElement('option'); o.value = p.nama; o.textContent = p.label; sel.appendChild(o);
  }
  const selC = $('contoh');
  (window.CONTOH_NASKAH || []).forEach((c, i) => {
    const o = document.createElement('option'); o.value = i; o.textContent = c.judul; selC.appendChild(o);
  });
  selC.onchange = async () => {
    if (selC.value === '') return;
    await terapkanNaskah(JSON.parse(JSON.stringify(window.CONTOH_NASKAH[+selC.value])));
  };
  bangunKatalog(); gambarKurva();
  document.addEventListener('creator2d:pakai', async e => {
  const data = e.detail && (e.detail.karakter || e.detail);
  if (!data || !naskah || !naskah.pemeran.length) return;
  const n = JSON.parse(JSON.stringify(naskah));
  n.gayaKarakter = '2d';
  n.pemeran[0].karakter2dData = data;
  n.pemeran[0].karakter2d = data.id;
  await terapkanNaskah(n);
  status('Karakter 2D "' + (data.nama || data.id) + '" dipakai untuk pemeran pertama.');
});
const awal = (window.CONTOH_NASKAH || [])[0] || { judul: 'Video Pertama', pemeran: [{ id: 'pakrt', nama: 'Pak RT', skin: 'pak-rt', posisi: [0, 0] }], adegan: [{ durasi: 5, kamera: { preset: 'mata', gerakan: 'dolly-maju' }, aksi: [{ pemeran: 'pakrt', animasi: 'lambai' }], dialog: [{ pemeran: 'pakrt', teks: 'Halo warga!' }] }] };
  await terapkanNaskah(JSON.parse(JSON.stringify(awal)));
  initPengaturan();
})();
