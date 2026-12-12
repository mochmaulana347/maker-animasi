// Uji skenario physical realism: node scripts/uji-fisik.js
// Jalan, lari, belok, berhenti, duduk, ambil benda, buka pintu, tangga,
// interaksi antarkarakter, collision, validator (masalah tanam + bersih).
const Fisik = require('../ui/modul/fisik.js');
let lulus = 0, gagal = 0;
function cek(nama, kondisi, detail) {
  if (kondisi) { lulus++; console.log('  ok  ', nama, detail || ''); }
  else { gagal++; console.log('  GAGAL', nama, detail || ''); }
}
const dekat = (a, b, tol) => Math.abs(a - b) <= (tol || 0.02);

// --- gait: kaki stance terkunci ke tanah (anti-sliding) ---
console.log('Gait & foot locking');
for (const v of [0.8, 1.55, 2.2, 3.4]) {
  let maksGeser = 0, duaMelayang = 0, sampel = 0;
  const dt = 1 / 60;
  for (let s = 0; s < 600; s++) {
    const jarak = v * s * dt, jarak2 = v * (s + 1) * dt;
    for (const sisi of [-1, 1]) {
      const a = Fisik.targetKaki(sisi, jarak, v);
      const b = Fisik.targetKaki(sisi, jarak2, v);
      if (a.stance && b.stance)
        maksGeser = Math.max(maksGeser,
          Math.abs((jarak2 + b.z) - (jarak + a.z)) / dt);
    }
    const ki = Fisik.targetKaki(-1, jarak, v), ka = Fisik.targetKaki(1, jarak, v);
    if (v <= 2.3 && ki.y > 0.02 && ka.y > 0.02) duaMelayang++;
    sampel++;
  }
  cek(`stance terkunci v=${v}`, maksGeser < 0.02, `geser maks ${maksGeser.toFixed(4)} u/dtk`);
  if (v <= 2.3) cek(`tidak dua kaki melayang v=${v}`, duaMelayang === 0, `${duaMelayang}/${sampel} frame`);
  const L = Fisik.panjangLangkah(v), f = Fisik.frekuensiLangkah(v);
  cek(`root motion konsisten v=${v}`, dekat(2 * L * f, v, 0.001),
    `langkah ${L.toFixed(2)} x2 x ${f.toFixed(2)}/dtk = ${(2 * L * f).toFixed(2)}`);
}

// --- IK dua sendi ---
console.log('IK kaki/tangan');
{
  // kaki menapak 0.4 di depan, tanah 0.975 di bawah pinggul
  const ik = Fisik.ikDuaSendi({ depan: 0.4, atas: -0.85 });
  const L1 = Fisik.DIM.paha, L2 = Fisik.DIM.betis;
  // rekonstruksi posisi ujung dari sudut
  const a1 = -ik.rotPangkalX, a2 = a1 - ik.rotSendiX;
  const depan = Math.sin(a1) * L1 + Math.sin(a2) * L2;
  const atas = -Math.cos(a1) * L1 - Math.cos(a2) * L2;
  cek('IK kaki mencapai target', dekat(depan, 0.4, 0.01) && dekat(atas, -0.85, 0.01),
    `hasil (${depan.toFixed(3)},${atas.toFixed(3)})`);
  cek('lutut menekuk wajar', ik.rotSendiX > 0.1 && ik.rotSendiX < 1.6, ik.rotSendiX.toFixed(2));
  const jauh = Fisik.ikDuaSendi({ depan: 2.5, atas: 0 });
  cek('target di luar jangkauan ditandai', !jauh.tercapai && jauh.jarak <= L1 + L2);
  const tangan = Fisik.ikDuaSendi({ depan: 0.55, atas: -0.55 },
    Fisik.DIM.lenganAtas, Fisik.DIM.lenganBawah, -1);
  cek('IK tangan siku menekuk', tangan.rotSendiX < 0, tangan.rotSendiX.toFixed(2));
}

// --- permukaan tangga/rampa/platform ---
console.log('Permukaan');
{
  const perm = [
    { jenis: 'tangga', x: 0, z: 0, w: 2, d: 2, tinggi: 0.8, anak: 4, arah: 'z+' },
    { jenis: 'platform', x: 5, z: 0, w: 2, d: 2, tinggi: 0.5 },
    { jenis: 'rampa', x: -5, z: 0, w: 2, d: 2, tinggi: 0.6, arah: 'x+' },
  ];
  cek('tangga anak pertama', dekat(Fisik.tinggiTanah(0, -0.9, perm), 0.2));
  cek('tangga anak terakhir', dekat(Fisik.tinggiTanah(0, 0.9, perm), 0.8));
  cek('platform', dekat(Fisik.tinggiTanah(5, 0, perm), 0.5));
  cek('rampa tengah', dekat(Fisik.tinggiTanah(-5, 0, perm), 0.3));
  cek('di luar permukaan = 0', Fisik.tinggiTanah(20, 20, perm) === 0);
  // kaki mengikuti tangga saat berjalan naik
  let naik = true, sbl = -1;
  for (let z = -1; z <= 1; z += 0.1) {
    const h = Fisik.tinggiTanah(0, z, perm);
    if (h < sbl - 1e-9) naik = false;
    sbl = h;
  }
  cek('tinggi tangga monoton naik', naik);
}

// --- collision swept ---
console.log('Collision');
{
  const dinding = [{ x: 0, z: -2, w: 6, d: 0.4, tinggi: 3, nama: 'dinding' }];
  const setengah = { x: 0.34, z: 0.24 };
  // gerak cepat menembus dinding dalam satu langkah besar (CCD)
  const r = Fisik.sweptAABB({ x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -4 }, setengah, dinding);
  cek('swept: tidak tembus dinding', r.pos.z > -2 + 0.2, `berhenti z=${r.pos.z.toFixed(2)}`);
  cek('swept: tabrakan tercatat', r.tabrak.includes('dinding'));
  // slide menyusuri dinding
  const r2 = Fisik.sweptAABB({ x: -2, y: 0, z: -1.5 }, { x: 2, y: 0, z: -2.6 }, setengah, dinding);
  cek('slide: tetap bergerak menyamping', r2.pos.x > 1.5 && r2.pos.z > -1.76,
    `(${r2.pos.x.toFixed(2)},${r2.pos.z.toFixed(2)})`);
  // di atas kotak boleh lewat
  const r3 = Fisik.sweptAABB({ x: 0, y: 3.5, z: 1 }, { x: 0, y: 3.5, z: -4 }, setengah, dinding);
  cek('di atas penghalang lewat', dekat(r3.pos.z, -4));
  // mulai dari dalam kotak: didorong keluar
  const r4 = Fisik.sweptAABB({ x: 0, y: 0, z: -2 }, { x: 0, y: 0, z: -2 }, setengah, dinding);
  cek('dari dalam kotak didorong keluar', Math.abs(r4.pos.z + 2) >= 0.44 - 0.01,
    `z=${r4.pos.z.toFixed(2)}`);
  // antarkarakter
  const pisah = Fisik.pisahAntarkarakter([
    { id: 'a', x: 0, z: 0 }, { id: 'b', x: 0.2, z: 0 }, { id: 'c', x: 3, z: 0, diam: true }]);
  const d = Math.hypot(pisah[0].x - pisah[1].x, pisah[0].z - pisah[1].z);
  cek('antarkarakter dipisah >= 0.62', d >= 0.619, d.toFixed(3));
}

// --- state machine ---
console.log('State machine');
{
  const m = new Fisik.MesinKeadaan();
  const urutan = [];
  const jalan = (sinyal, n) => { for (let i = 0; i < n; i++) urutan.push(m.update(sinyal, 1 / 30).state); };
  jalan({ kecepatan: 0, diTanah: true }, 5);
  jalan({ kecepatan: 0.8, diTanah: true }, 20);
  jalan({ kecepatan: 1.55, diTanah: true }, 20);
  jalan({ kecepatan: 3.4, diTanah: true }, 20);
  jalan({ kecepatan: 0.1, diTanah: true }, 20);
  jalan({ kecepatan: 0, diTanah: true }, 20);
  const ringkas = urutan.filter((s, i) => i === 0 || s !== urutan[i - 1]);
  cek('idle->jalan->lari->berhenti->idle',
    JSON.stringify(ringkas) === JSON.stringify(['idle', 'jalan', 'lari', 'berhenti', 'idle']),
    ringkas.join('->'));
  const m2 = new Fisik.MesinKeadaan();
  const seq2 = [];
  const langkah2 = (s, n) => { for (let i = 0; i < n; i++) seq2.push(m2.update(s, 1 / 30).state); };
  langkah2({ kecepatan: 1.5, diTanah: true }, 10);
  langkah2({ kecepatan: 1.5, diTanah: false, kecepatanVertikal: 2 }, 8);
  langkah2({ kecepatan: 1.5, diTanah: false, kecepatanVertikal: -2 }, 8);
  langkah2({ kecepatan: 0.4, diTanah: true }, 20);
  const r2 = seq2.filter((s, i) => i === 0 || s !== seq2[i - 1]);
  cek('jalan->lompat->jatuh->mendarat->…',
    r2.includes('lompat') && r2.includes('jatuh') && r2.includes('mendarat'), r2.join('->'));
  const m3 = new Fisik.MesinKeadaan();
  m3.update({ postur: 'duduk', diTanah: true }, 1 / 30);
  cek('duduk', m3.state === 'duduk');
  for (let i = 0; i < 30; i++) m3.update({ postur: 'berdiri', diTanah: true }, 1 / 30);
  cek('duduk->berdiri->idle', m3.state === 'idle', m3.state);
  const m4 = new Fisik.MesinKeadaan();
  m4.update({ interaksi: 'ambil', diTanah: true }, 1 / 30);
  cek('reaching saat ambil', m4.state === 'reaching', m4.state);
  for (let i = 0; i < 40; i++) m4.update({ interaksi: 'ambil', diTanah: true }, 1 / 30);
  cek('reaching->grabbing', m4.state === 'grabbing', m4.state);
  m4.update({ interaksi: 'pegang', diTanah: true }, 1 / 30);
  cek('holding', m4.state === 'holding');
  m4.update({ interaksi: 'lepas', diTanah: true }, 1 / 30);
  cek('releasing', m4.state === 'releasing');
}

// --- interaksi lingkungan ---
console.log('Interaksi');
{
  const duduk = Fisik.koreksiInteraksi({ jenis: 'duduk', titik: [1, 2], tinggi: 0.55 }, { x: 0, z: 0 });
  cek('duduk mengikuti kursi', dekat(duduk.pos.y, 0.195) && duduk.postur === 'duduk',
    `y=${duduk.pos.y.toFixed(3)}`);
  const pintu = Fisik.koreksiInteraksi({ jenis: 'pintu', titik: [0.4, -2] }, { x: 0, z: -1.4 });
  cek('tangan ke handle pintu', dekat(pintu.tanganTarget.y, 1.05));
  const ambil = Fisik.koreksiInteraksi({ jenis: 'ambil', titik: [0.5, 0.5], tinggi: 0.8, properti: 'cangkir' }, { x: 0, z: 0 });
  cek('ambil: attachment properti', ambil.properti === 'cangkir');
  const dorong = Fisik.koreksiInteraksi({ jenis: 'dorong', titik: [0, 1], tinggi: 0.9 }, { x: 0, z: 0 });
  cek('dorong: dua tangan + condong', dorong.duaTangan && dorong.condong > 0);
  cek('interaksi tak dikenal = null', Fisik.koreksiInteraksi({ jenis: 'terbang' }, { x: 0, z: 0 }) === null);
}

// --- batas sendi & gravitasi ---
console.log('Sendi & keseimbangan');
{
  const { pose, dilanggar } = Fisik.batasiSendi({ lututKiriX: 3.5, kepalaY: 2, badanX: 0.2 });
  cek('sendi dibatasi', pose.lututKiriX === 2.45 && pose.kepalaY === 1.35 && dilanggar.length === 2);
  const cgJalan = Fisik.pusatGravitasi({ kecepatan: 1.55, fase: Math.PI / 2 });
  const cgDiam = Fisik.pusatGravitasi({ kecepatan: 0, fase: 0 });
  cek('CG bergeser ke kaki tumpu', Math.abs(cgJalan.x) > 0.03 && cgDiam.x === 0);
  cek('CG condong saat lari', Fisik.pusatGravitasi({ kecepatan: 3.4 }).z > cgDiam.z);
}

// --- validator: naskah bersih vs masalah tanam ---
console.log('Validator');
function frameBersih() {
  const frames = [], dt = 1 / 30, v = 1.55;
  for (let f = 0; f < 180; f++) {
    const t = f * dt, jarak = v * t;
    const kaki = sisi => {
      const k = Fisik.targetKaki(sisi, jarak, v);
      return { x: k.x, y: k.y, z: jarak + k.z, stance: k.stance };
    };
    frames.push({ t, pemeran: {
      a: { pos: { x: 0, y: 0, z: jarak }, hadap: 0, anim: 'jalan', postur: 'berdiri',
        pose: { lututKiriX: 0.5, kepalaY: 0.1 }, kakiKiri: kaki(-1), kakiKanan: kaki(1) },
      b: { pos: { x: 3, y: 0, z: 2 }, hadap: 0, anim: 'idle', postur: 'berdiri', pose: {} },
    } });
  }
  return frames;
}
{
  const bersih = Fisik.validasiTimeline(frameBersih(), {});
  cek('timeline bersih: 0 masalah', bersih.length === 0,
    bersih.map(m => m.jenis + ':' + m.pesan).join('; '));
  // tanam masalah: floating, teleport, tembus dinding, tumpuk, sendi, sliding
  const frames = frameBersih();
  frames[60].pemeran.a.pos.y = 0.8;                       // floating
  for (let f = 90; f < 180; f++) frames[f].pemeran.a.pos.x += 3;  // teleport di 90
  frames[100].pemeran.a.pose = { lututKiriX: 4 };         // sendi mustahil
  for (let f = 120; f < 150; f++) {                       // bertumpuk dengan b
    frames[f].pemeran.a.pos.x = 3; frames[f].pemeran.a.pos.z = 2;
  }
  const masalah = Fisik.validasiTimeline(frames, {
    penghalang: [{ x: 3, z: 2, w: 1, d: 1, tinggi: 3, nama: 'meja besar' }],
  });
  const jenis = new Set(masalah.map(m => m.jenis));
  for (const j of ['floating', 'teleport', 'joint-rotation', 'body-intersection', 'wall-penetration'])
    cek(`validator menemukan ${j}`, jenis.has(j), [...jenis].join(','));
  cek('masalah punya timestamp & autofix',
    masalah.every(m => typeof m.mulai === 'number' && m.autofix && m.keparahan));
  // foot sliding tanam: kaki stance ikut root
  const frames2 = frameBersih();
  for (const fr of frames2) {
    fr.pemeran.a.kakiKiri = { x: -0.17, y: 0, z: fr.pemeran.a.pos.z + 0.3, stance: true };
  }
  const m2 = Fisik.validasiTimeline(frames2, {});
  cek('validator menemukan foot-sliding', m2.some(m => m.jenis === 'foot-sliding'));
  // kontak objek salah
  const m3 = Fisik.validasiTimeline(
    [{ t: 0, pemeran: { a: { pos: { x: 0, y: 0, z: 0 }, anim: 'idle', postur: 'berdiri',
      tanganKanan: { x: 0.4, y: 1, z: 0.2 } } } }],
    { interaksi: [{ pemeran: 'a', jenis: 'pintu', titik: [2, -2], tinggi: 1.05, mulai: 0, selesai: 1 }] });
  cek('validator menemukan object-contact', m3.some(m => m.jenis === 'object-contact'));
}

// --- schema ---
console.log('Schema API');
{
  const lama = { judul: 'Lama', pemeran: [], adegan: [{ durasi: 3, aksi: [] }] };
  cek('naskah lama (tanpa versiApi) sah', Fisik.validasiSchema(lama).sah);
  const baru = { versiApi: 2, fisik: { permukaan: [{ jenis: 'tangga', x: 0, z: 0 }] },
    adegan: [{ aksi: [{ pemeran: 'a', interaksi: { jenis: 'duduk', titik: [0, 0] } }] }] };
  cek('naskah v2 sah', Fisik.validasiSchema(baru).sah);
  const rusak = { adegan: [{ aksi: [{ pemeran: 'a', interaksi: { jenis: 'terbang' } }] }] };
  cek('interaksi tak sah = error', !Fisik.validasiSchema(rusak).sah);
  const masaDepan = { versiApi: 99, fieldBaru: 1, adegan: [] };
  const hasil = Fisik.validasiSchema(masaDepan);
  cek('versi masa depan = warning bukan error', hasil.sah && hasil.warning.length >= 2,
    hasil.warning.join('; '));
}

// --- performa validator ---
{
  const frames = frameBersih();
  const t0 = Date.now();
  for (let i = 0; i < 20; i++) Fisik.validasiTimeline(frames, {});
  const ms = (Date.now() - t0) / 20;
  cek('validator 180 frame cepat', ms < 50, `${ms.toFixed(1)} ms/run`);
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
