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
function cine(id, bawaan) { const el = $(id); return el ? +el.value : bawaan; }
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
  if (!dariEditor) $('editor').value = JSON.stringify(naskah, null, 2);
  sinkronPanel();
  await bangunDunia();
  tSekarang = 0; narasiTerakhir = -1;
  gambarFrame(0);
  $('infoNaskah').textContent = `${naskah.adegan.length} adegan • ${totalDurasi.toFixed(0)} detik • ${naskah.pemeran.length} pemeran`;
  status('Naskah siap. Tekan Putar untuk pratinjau, atau Render MP4.');
}
function normalisasi(o) {
  if (!o || typeof o !== 'object') throw new Error('Naskah harus objek JSON');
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
    musik: naskah.musik, figuran: naskah.figuran !== false };
  for (let j = 0; j <= i && j < naskah.adegan.length; j++) {
    const a = naskah.adegan[j];
    if (a.panggung) s.panggung = a.panggung;
    if (a.waktu) s.waktu = a.waktu;
    if (a.cuaca) s.cuaca = a.cuaca;
    if (a.musik) s.musik = a.musik;
    if (a.figuran !== undefined) s.figuran = a.figuran !== false;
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
    if (naskah.gayaKarakter === 'stickman') {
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
  let gestureTahan = null, gestureAktif = null, bergerak = false;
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
          const dari = pos.clone(), jarak = dari.distanceTo(tujuanPos);
          const durJalan = Math.max(0.6, aksi.durasi || jarak / 1.55);
          const prog = jepit((t - mulai) / durJalan, 0, 1);
          pos.lerpVectors(dari, tujuanPos, halus(prog));
          if (prog < 1 && jarak > 0.05) {
            hadap = Math.atan2(tujuanPos.x - dari.x, tujuanPos.z - dari.z);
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
        // tempo normal: tanpa durasi eksplisit, kecepatan jalan manusia
        // ~1.55 satuan/detik (lari ~3.4), bukan mengisi sisa adegan
        const segDur = Math.max(0.4, aksi.durasi ||
          dari.distanceTo(tujuan) / (aksi.animasi === 'lari' || aksi.animasi === 'berlari-panik' ? 3.4 : 1.55));
        const prog = jepit((t - mulai) / segDur, 0, 1);
        pos.lerpVectors(dari, tujuan, halus(prog));
        postur = 'berdiri'; gestureTahan = null;
        if (prog < 1 && dari.distanceTo(tujuan) > 0.05) {
          hadap = Math.atan2(tujuan.x - dari.x, tujuan.z - dari.z);
          // animasi gerak khusus: naik motor/sepeda/gerobak/mengendap/panik
          const gerakKhusus = { 'naik-motor': 'idle', 'bersepeda': 'idle',
            'mendorong-gerobak': 'jalan', 'mengendap': 'jalan', 'berlari-panik': 'lari' };
          if (gerakKhusus[aksi.animasi]) {
            gestureTahan = aksi.animasi; anim = gerakKhusus[aksi.animasi];
          } else anim = aksi.animasi === 'lari' ? 'lari' : 'jalan';
          animAdegan = i; bergerak = true;
        } else { pos = tujuan; if (animAdegan === i) anim = 'idle'; bergerak = false; }
        continue;
      }
      if (aksi.postur) postur = aksi.postur;
      if (aksi.ekspresi) {
        ekspresi = aksi.ekspresi;
        if (aksi.aksen === undefined) aksen = undefined; // kembali otomatis
      }
      if (aksi.ekspresiIntensitas !== undefined) ekspresiIntensitas = aksi.ekspresiIntensitas;
      if (aksi.lirikan !== undefined) lirikan = aksi.lirikan;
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
  return { pos, hadap, anim, bergerak, postur, ekspresi, ekspresiIntensitas, lirikan, aksen, properti, gesture, gestureT, gestureDurasi };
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
      const segDur = Math.max(0.4, aksi.durasi ||
        pos.distanceTo(tujuan) / (aksi.animasi === 'lari' ? 3.4 : 1.55));
      const prog = jepit((t - mulai) / segDur, 0, 1);
      pos.lerpVectors(pos.clone(), tujuan, halus(prog));
    }
  }
  return pos;
}
function aturKamera(t) {
  const { a, lokal } = adeganPada(t);
  // Preset film: establishing | medium | two-shot | close-up |
  // over-shoulder | shot-reverse (+ preset lama lebar/mata/dekat/atas).
  const presetFilm = { establishing: 'lebar', wide: 'lebar', medium: 'mata',
    'two-shot': 'mata', 'close-up': 'dekat', closeup: 'dekat',
    'over-shoulder': 'mata', ots: 'mata', 'shot-reverse': 'mata', srs: 'mata' };
  const presetMentah = a.kamera.preset || 'mata';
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
        pos.copy(lawan.pos).addScaledVector(sumbu, -1.7).addScaledVector(tegak, 1.15);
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
    // rule of thirds: geser titik aim menyamping supaya subjek duduk
    // di sepertiga frame, bukan selalu persis di tengah
    const arahPandang = target.clone().sub(pos).normalize();
    const sampingKamera = new THREE.Vector3()
      .crossVectors(arahPandang, new THREE.Vector3(0, 1, 0)).normalize();
    target.addScaledVector(sampingKamera, preset === 'dekat' ? -0.42 : -0.6);
  }
  // Gerakan kamera bermotivasi & kecil; bawaan diam seperti film drama.
  const kec = +$('kecKamera').value, g = halus(jepit(lokal * kec, 0, 1));
  window.__rackFokus = 0;
  const arah = target.clone().sub(pos).normalize();
  const samping = new THREE.Vector3().crossVectors(arah, new THREE.Vector3(0, 1, 0)).normalize();
  switch (a.kamera.gerakan) {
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
    case 'handheld':
      pos.x += Math.sin(t * 1.6) * 0.025; pos.y += Math.sin(t * 2.1 + 1) * 0.018;
      break;
    default: break; // diam: shot statis, tanpa guncangan
  }
  camera.position.copy(pos); camera.lookAt(target); camera.updateProjectionMatrix();
}
let kanvasPrev = null, polaGrain = null;
function kompositCinematic(t, cineTotal) {
  const W = layar.width, H = layar.height;
  const dof = cine('cineDof', 0.25) * cineTotal *
    (window.__rackFokus ? 0.5 + window.__rackFokus : 1);
  const blurGerak = cine('cineBlur', 0.12) * cineTotal;
  ctx2d.save();
  ctx2d.globalCompositeOperation = 'source-over';
  ctx2d.globalAlpha = 1; ctx2d.filter = 'none';
  if (dof > 0.03) {
    // DOF ringan: latar blur, bidang tengah (subjek) tetap tajam
    ctx2d.filter = `blur(${(dof * 7).toFixed(1)}px)`;
    ctx2d.drawImage(glCanvas, -8, -8, W + 16, H + 16);
    ctx2d.filter = 'none';
    ctx2d.beginPath();
    ctx2d.ellipse(W / 2, H * 0.46, W * (0.62 - dof * 0.14), H * (0.42 - dof * 0.08), 0, 0, Math.PI * 2);
    ctx2d.clip();
    ctx2d.drawImage(glCanvas, 0, 0, W, H);
    ctx2d.restore(); ctx2d.save();
  } else {
    ctx2d.drawImage(glCanvas, 0, 0, W, H);
  }
  // motion blur natural: sisa frame sebelumnya sangat tipis
  if (blurGerak > 0.03 && kanvasPrev && kanvasPrev.width === W) {
    ctx2d.globalAlpha = blurGerak * 0.32;
    ctx2d.drawImage(kanvasPrev, 0, 0);
    ctx2d.globalAlpha = 1;
  }
  if (!kanvasPrev) kanvasPrev = document.createElement('canvas');
  if (kanvasPrev.width !== W || kanvasPrev.height !== H) { kanvasPrev.width = W; kanvasPrev.height = H; }
  kanvasPrev.getContext('2d').drawImage(layar, 0, 0);
  // color grading cinematic: hangat lembut + vignette sangat tipis
  if (cineTotal > 0.03) {
    ctx2d.globalCompositeOperation = 'soft-light';
    ctx2d.fillStyle = `rgba(255,196,130,${0.16 * cineTotal})`;
    ctx2d.fillRect(0, 0, W, H);
    ctx2d.globalCompositeOperation = 'source-over';
    const vg = ctx2d.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42,
      W / 2, H / 2, Math.max(W, H) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(8,6,4,${0.2 * cineTotal})`);
    ctx2d.fillStyle = vg; ctx2d.fillRect(0, 0, W, H);
  }
  // film grain halus (deterministik mengikuti t agar render stabil)
  const grain = cine('cineGrain', 0.18) * cineTotal;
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
    for (let x = -ox; x < W; x += 140)
      for (let y = -oy; y < H; y += 140) ctx2d.drawImage(polaGrain, x, y);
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
  let pemeranPertama = true;
  for (const [id, p] of pemeran) {
    // "tampil": daftar pemeran yang hadir di adegan ini (naskah banyak
    // lokasi); tanpa field ini semua pemeran tampil seperti dulu.
    p.karakter.grup.visible = !a.tampil || a.tampil.includes(id);
    if (!p.karakter.grup.visible) continue;
    const st = posisiPemeran(id, t);
    p.karakter.grup.position.copy(st.pos);
    p.karakter.grup.rotation.y = st.hadap;
    const keadaan = {
      animasi: st.anim, postur: st.postur, ekspresi: st.ekspresi,
      ekspresiIntensitas: st.ekspresiIntensitas, lirikan: st.lirikan, aksen: st.aksen,
      properti: st.properti, intensitasGerak: cine('cineGerak', 1),
      gesture: st.gesture, gestureT: st.gestureT, gestureDurasi: st.gestureDurasi,
      bicara: !!(dialogAktif && dialogAktif.pemeran === id),
      bicaraTeks: dialogAktif && dialogAktif.pemeran === id ? dialogAktif.teks : null,
      bicaraProgres: dialogAktif && dialogAktif.pemeran === id
        ? Math.max(0, Math.min(1, (tLokalDialog - (dialogAktif.mulai || 0)) /
            (dialogAktif.durasi || a.durasi || 3))) : 0,
    };
    if (katalogAktif && pemeranPertama) Object.assign(keadaan, keadaanKatalog());
    pemeranPertama = false;
    p.karakter.setKeadaan(keadaan);
    p.karakter.update(dtAnim !== undefined ? dtAnim : 1 / 30);
  }
  panggung.update(dtAnim !== undefined ? dtAnim : 1 / 30);
  if (efekCuaca) efekCuaca.update(dtAnim !== undefined ? dtAnim : 1 / 30);
  aturKamera(t);
  // cinematic: cahaya, partikel, kehalusan dari panel
  const cineTotal = cine('cineTotal', 1);
  window.Cinematic.halus = cine('cineHalus', 1);
  renderer.toneMappingExposure = 1.02 * cine('cineCahaya', 1);
  debu.material.opacity = 0.34 * cine('cinePartikel', 0.35) * cineTotal;
  debu.visible = debu.material.opacity > 0.005;
  debu.position.x = Math.sin(t * 0.11) * 1.4;      // angin sangat pelan
  debu.position.y = Math.sin(t * 0.07 + 2) * 0.35;
  renderer.render(scene, camera);
  kompositCinematic(t, cineTotal);
  // komposit + teks
  if ($('subtitleOn').checked) gambarTeks(a, i, t);
  $('seek').value = totalDurasi ? Math.round(t / totalDurasi * 1000) : 0;
  $('waktu').textContent = fmt(t) + ' / ' + fmt(totalDurasi);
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
function polaMusik(jenis) {
  return {
    ceria: { tempo: 132, nada: [523, 587, 659, 784, 659, 587, 523, 587], bass: [131, 196, 175, 196] },
    tenang: { tempo: 84, nada: [392, 440, 494, 587, 494, 440], bass: [98, 147, 131, 147] },
    malam: { tempo: 72, nada: [330, 392, 440, 392, 330, 294], bass: [82, 110, 98, 110] },
    sedih: { tempo: 54, nada: [440, 523, 659, 587, 523, 494, 440, 392], bass: [110, 87, 98, 82], pad: true },
  }[jenis];
}
function jadwalMusik(ctx, tujuan, jenis, volume, durasi, offset) {
  offset = offset || 0;
  const p = polaMusik(jenis); if (!p) return;
  const gain = ctx.createGain(); gain.gain.value = volume * 0.16; gain.connect(tujuan);
  const langkah = 60 / p.tempo / 2;
  for (let t = 0, i = 0; t < durasi; t += langkah, i++) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = jenis === 'sedih' ? 'sine' : 'triangle'; o.frequency.value = p.nada[i % p.nada.length];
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

// ---------- transport ----------
let rafId = null, tDinding = 0;
function putar() {
  hentiKatalog();
  if (main) return pause();
  main = true; $('btnMain').textContent = '⏸ Jeda';
  tDinding = performance.now() - tSekarang * 1000;
  mulaiMusikPreview();
  const langkah = now => {
    if (!main) return;
    tSekarang = (now - tDinding) / 1000;
    if (tSekarang >= totalDurasi) { tSekarang = totalDurasi; gambarFrame(tSekarang); return pause(true); }
    const { i, a } = adeganPada(tSekarang);
    if (i !== narasiTerakhir) { narasiTerakhir = i; if (a.narasi) ucapNarasi(a.narasi); }
    gambarFrame(tSekarang, 1 / 60);
    rafId = requestAnimationFrame(langkah);
  };
  rafId = requestAnimationFrame(langkah);
}
function pause(selesai) {
  main = false; $('btnMain').textContent = '▶ Putar';
  cancelAnimationFrame(rafId); hentiMusikPreview();
  if (window.speechSynthesis) speechSynthesis.cancel();
  if (selesai) status('Pratinjau selesai.');
}
$('btnMain').onclick = putar;
$('btnAwal').onclick = () => { pause(); tSekarang = 0; narasiTerakhir = -1; gambarFrame(0); };
$('seek').oninput = e => { hentiKatalog(); pause(); tSekarang = e.target.value / 1000 * totalDurasi; narasiTerakhir = -1; gambarFrame(tSekarang); };

// ---------- render ----------
function progres(p, teks) {
  $('progres').style.display = p === null ? 'none' : 'block';
  if (p !== null) $('progres').firstElementChild.style.width = Math.round(p * 100) + '%';
  if (teks) status(teks);
}
async function render() {
  if (renderAktif || !naskah) return;
  pause(); renderAktif = true; batalRender = false;
  $('btnRender').disabled = true; $('btnBatal').disabled = false;
  try {
    if ($('modeRender').value === 'kualitas') await renderKualitas();
    else await renderCepat();
  } catch (e) {
    status('Render gagal: ' + e.message + ' — coba Mode Cepat, atau pasang ffmpeg (lihat README).');
  } finally {
    renderAktif = false; $('btnRender').disabled = false; $('btnBatal').disabled = true;
    progres(null); gambarFrame(tSekarang);
  }
}
$('btnRender').onclick = render;
$('btnBatal').onclick = () => { batalRender = true; };

async function renderKualitas() {
  if (!tauri) throw new Error('Mode Kualitas hanya di aplikasi desktop. Di browser pakai Mode Cepat.');
  const fps = +$('fps').value, totalFrame = Math.ceil(totalDurasi * fps);
  const folder = await tauri('siapkan_folder_render', { folder: $('folderHasil').value || null, judul: naskah.judul });
  const t0 = performance.now();
  for (let f = 0; f < totalFrame; f++) {
    if (batalRender) throw new Error('Dibatalkan user');
    gambarFrame(f / fps, 1 / fps);
    const data = layar.toDataURL('image/jpeg', 0.92).split(',')[1];
    await tauri('simpan_frame', { folder, indeks: f, data });
    if (f % 5 === 0) {
      const p = f / totalFrame, sisa = (performance.now() - t0) / Math.max(1, f) * (totalFrame - f) / 1000;
      progres(p, `Render frame ${f}/${totalFrame} • sisa ±${Math.ceil(sisa)} detik`);
      await new Promise(r => setTimeout(r, 0));
    }
  }
  // audio musik sebagai WAV
  let audioWav = null;
  if ($('musik').value !== 'tanpa') {
    progres(0.97, 'Membuat audio musik…');
    audioWav = await buatWavMusik();
  }
  progres(0.99, 'Menggabungkan jadi MP4 dengan ffmpeg…');
  const hasil = await tauri('encode_mp4', { folder, fps, audioWav });
  progres(1, 'Selesai! ' + hasil);
  status('✅ MP4 jadi: ' + hasil);
}
async function buatWavMusik() {
  const sr = 44100, off = new OfflineAudioContext(2, Math.ceil(sr * totalDurasi), sr);
  jadwalMusikNaskah(off, off.destination, 0);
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
  if ($('musik').value !== 'tanpa') {
    const dest = audioCtx.createMediaStreamDestination();
    jadwalMusikNaskah(audioCtx, dest, 0);
    dest.stream.getAudioTracks().forEach(tr => stream.addTrack(tr));
  }
  const mime = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
  if (!mime) throw new Error('MediaRecorder tidak didukung perangkat ini');
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
  const potongan = []; rec.ondataavailable = e => potongan.push(e.data);
  const selesai = new Promise(r => rec.onstop = r);
  rec.start(250);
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
['cineTotal','cineGerak','cineHalus','cineDof','cineGrain','cineBlur','cinePartikel','cineCahaya','kecKamera']
  .forEach(id => { const el = $(id); if (el) el.oninput = () => gambarFrame(tSekarang); });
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

window.__maker = { terapkanNaskah, gambarFrame, posisiPemeran,
  get naskah() { return naskah; }, get totalDurasi() { return totalDurasi; },
  setWaktu(t) { tSekarang = t; gambarFrame(t); } };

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
  bangunKatalog();
  const awal = (window.CONTOH_NASKAH || [])[0] || { judul: 'Video Pertama', pemeran: [{ id: 'pakrt', nama: 'Pak RT', skin: 'pak-rt', posisi: [0, 0] }], adegan: [{ durasi: 5, kamera: { preset: 'mata', gerakan: 'dolly-maju' }, aksi: [{ pemeran: 'pakrt', animasi: 'lambai' }], dialog: [{ pemeran: 'pakrt', teks: 'Halo warga!' }] }] };
  await terapkanNaskah(JSON.parse(JSON.stringify(awal)));
})();
