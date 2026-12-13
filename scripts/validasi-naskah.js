// Validasi naskah Maker Animasi: node scripts/validasi-naskah.js contoh/*.json
const fs = require('fs');
global.window = global;
require('../ui/modul/gesture.js');
const Fisik = require('../ui/modul/fisik.js');
const G = global.Gesture;
const K2D = require('../ui/modul/karakter2d.js');
const PANG = ['jalan-kampung', 'pos-ronda', 'warung-kopi', 'dalam-rumah', 'mushola',
  'bengkel', 'minimarket', 'lapangan', 'puskesmas', 'balai-desa'];
const SKIN = ('pak-rt bapak-ronda bapak-warung ibu-daster ibu-kerudung mas-ojol satpam ' +
  'ibu-warung-hijab petani-lokal anak-sd anak-smp mbak-kasir kakek-sarung nenek-kebaya bapak-kantor ' +
  'pink-hoodie streetwear mekanik petani kakek baker skater-cowo skater-cewe ' +
  'gamer-cowo gamer-cewe pemadam anak-sekolah').split(' ');
const ANIM = ['idle', 'jalan', 'lari', 'ngobrol'];
let gagal = 0;
for (const berkas of process.argv.slice(2)) {
  const salah = [];
  let n;
  try { n = JSON.parse(fs.readFileSync(berkas, 'utf8')); }
  catch (e) { console.log(berkas, 'JSON RUSAK:', e.message); gagal++; continue; }
  for (const f of ['judul', 'rasio', 'resolusi', 'fps', 'panggung', 'waktu', 'cuaca',
    'gayaKarakter', 'musik', 'pemeran', 'adegan'])
    if (n[f] === undefined) salah.push('field hilang: ' + f);
  const skema = Fisik.validasiSchema(n);
  salah.push(...skema.error);
  for (const w of skema.warning) console.log(berkas, 'PERINGATAN:', w);
  if (!PANG.includes(n.panggung)) salah.push('panggung tidak dikenal: ' + n.panggung);
  if (!['ceria', 'tenang', 'malam', 'sedih', 'tanpa'].includes(n.musik && n.musik.jenis))
    salah.push('musik.jenis tidak valid');
  const ids = new Set();
  for (const p of n.pemeran || []) {
    if (ids.has(p.id)) salah.push('id dobel: ' + p.id);
    ids.add(p.id);
    const gayaP = p.gaya || n.gayaKarakter;
    if (!['blok','stickman','2d'].includes(gayaP)) salah.push('gaya tidak dikenal: ' + gayaP);
    if (gayaP !== '2d' && !SKIN.includes(p.skin)) salah.push('skin tidak dikenal: ' + p.skin);
    if (p.karakter2d && typeof p.karakter2d === 'string' &&
        !K2D.PRESET[p.karakter2d] && !p.karakter2dData)
      salah.push('karakter2d tidak dikenal (preset: ' + Object.keys(K2D.PRESET).join(', ') +
        '; atau sertakan karakter2dData): ' + p.karakter2d);
    if (p.karakter2dData) {
      const v = K2D.validasiKarakter(p.karakter2dData);
      if (!v.sah) salah.push('karakter2dData ' + p.id + ': ' + v.error.join('; '));
    }
    if (!Array.isArray(p.posisi) || p.posisi.some(v => Math.abs(v) > 8))
      salah.push('posisi di luar -8..8: ' + p.id);
  }
  let total = 0;
  (n.adegan || []).forEach((a, i) => {
    total += a.durasi || 0;
    // suasana per adegan (opsional, berlanjut sampai diganti)
    if (a.panggung && !PANG.includes(a.panggung)) salah.push(`adegan ${i + 1}: panggung ${a.panggung}`);
    if (a.waktu && !['siang', 'sore', 'malam'].includes(a.waktu)) salah.push(`adegan ${i + 1}: waktu ${a.waktu}`);
    if (a.cuaca && !['cerah', 'hujan', 'salju'].includes(a.cuaca)) salah.push(`adegan ${i + 1}: cuaca ${a.cuaca}`);
    if (a.musik && !['ceria', 'tenang', 'malam', 'sedih', 'tanpa'].includes(a.musik.jenis))
      salah.push(`adegan ${i + 1}: musik.jenis ${a.musik.jenis}`);
    for (const id of a.tampil || [])
      if (!ids.has(id)) salah.push(`adegan ${i + 1}: tampil tak dikenal ${id}`);
    for (const aksi of a.aksi || []) {
      if (!ids.has(aksi.pemeran)) salah.push(`adegan ${i + 1}: pemeran tak dikenal ${aksi.pemeran}`);
      if (aksi.animasi && !ANIM.includes(aksi.animasi) && !G.POSTUR.includes(aksi.animasi) &&
          !G.GESTURE[aksi.animasi] && !G.TAHAN.includes(aksi.animasi))
        salah.push(`adegan ${i + 1}: animasi tak dikenal ${aksi.animasi}`);
      if (aksi.postur && !G.POSTUR.includes(aksi.postur)) salah.push(`adegan ${i + 1}: postur ${aksi.postur}`);
      if (aksi.gesture && !G.GESTURE[aksi.gesture] && !G.TAHAN.includes(aksi.gesture))
        salah.push(`adegan ${i + 1}: gesture ${aksi.gesture}`);
      if (aksi.ekspresi && !G.EKSPRESI.includes(G.normalisasiEkspresi(aksi.ekspresi)) &&
          !K2D.EKSPRESI[K2D.normalisasiEkspresi(aksi.ekspresi)])
        salah.push(`adegan ${i + 1}: ekspresi ${aksi.ekspresi}`);
      if (aksi.aksen !== undefined && aksi.aksen !== null) {
        const daftarAksen = Array.isArray(aksi.aksen) ? aksi.aksen : [aksi.aksen];
        for (const a of daftarAksen)
          if (!G.AKSEN.includes(G.AKSEN_ALIAS[String(a).toLowerCase()] || String(a).toLowerCase()))
            salah.push(`adegan ${i + 1}: aksen ${a}`);
      }
      if (aksi.ekspresiIntensitas !== undefined &&
          !(aksi.ekspresiIntensitas >= 0 && aksi.ekspresiIntensitas <= 1))
        salah.push(`adegan ${i + 1}: ekspresiIntensitas di luar 0..1`);
      if (aksi.lirikan !== undefined &&
          (!Array.isArray(aksi.lirikan) || aksi.lirikan.length !== 2 ||
           aksi.lirikan.some(v => Math.abs(v) > 1)))
        salah.push(`adegan ${i + 1}: lirikan harus [x,y] -1..1`);
      if (aksi.properti !== undefined && aksi.properti !== null &&
          !G.PROPERTI.includes(aksi.properti))
        salah.push(`adegan ${i + 1}: properti ${aksi.properti}`);
      if ((aksi.animasi === 'jalan' || aksi.animasi === 'lari') && !aksi.ke)
        salah.push(`adegan ${i + 1}: jalan tanpa ke`);
      if (aksi.ke && aksi.ke.some(v => Math.abs(v) > 8)) salah.push(`adegan ${i + 1}: ke di luar -8..8`);
      if (aksi.posisi && (!Array.isArray(aksi.posisi) || aksi.posisi.some(v => Math.abs(v) > 8)))
        salah.push(`adegan ${i + 1}: posisi di luar -8..8`);
      if (aksi.target && !ids.has(aksi.target)) salah.push(`adegan ${i + 1}: target ${aksi.target}`);
      if (aksi.lihat !== undefined && aksi.lihat !== null &&
          !Array.isArray(aksi.lihat) && !ids.has(aksi.lihat))
        salah.push(`adegan ${i + 1}: lihat tak dikenal ${aksi.lihat}`);
      if ((aksi.mulai || 0) >= a.durasi) salah.push(`adegan ${i + 1}: mulai melewati durasi`);
      if (aksi.interaksi && aksi.interaksi.properti &&
          !G.PROPERTI.includes(aksi.interaksi.properti))
        salah.push(`adegan ${i + 1}: interaksi.properti ${aksi.interaksi.properti}`);
    }
    for (const d of a.dialog || [])
      if (!ids.has(d.pemeran)) salah.push(`adegan ${i + 1}: dialog pemeran ${d.pemeran}`);
    if (a.kamera && a.kamera.target && !ids.has(a.kamera.target))
      salah.push(`adegan ${i + 1}: kamera.target ${a.kamera.target}`);
    const PRESET = ['lebar','mata','dekat','atas','establishing','wide','medium',
      'two-shot','close-up','over-shoulder','shot-reverse','low-angle','high-angle','static','auto'];
    if (a.mood && !['otomatis','netral','hangat','dingin','sedih','tegang','pagi','malam'].includes(a.mood))
      salah.push(`adegan ${i + 1}: mood ${a.mood}`);
    for (const sh of (a.kamera && a.kamera.shots) || []) {
      if (sh.preset && !PRESET.includes(sh.preset))
        salah.push(`adegan ${i + 1}: shots.preset ${sh.preset}`);
      for (const f of ['target','lawan','bahu'])
        if (sh[f] && !ids.has(sh[f])) salah.push(`adegan ${i + 1}: shots.${f} ${sh[f]}`);
      if ((sh.mulai || 0) >= a.durasi) salah.push(`adegan ${i + 1}: shots.mulai melewati durasi`);
    }
    for (const f of ['fokus','fokusDari']) {
      const v = a.kamera && a.kamera[f];
      if (v !== undefined && v !== null && typeof v !== 'number' &&
          !Array.isArray(v) && !ids.has(v))
        salah.push(`adegan ${i + 1}: kamera.${f} ${v}`);
    }
    if (a.kamera && a.kamera.preset && !PRESET.includes(a.kamera.preset))
      salah.push(`adegan ${i + 1}: kamera.preset ${a.kamera.preset}`);
    for (const f of ['lawan','bahu'])
      if (a.kamera && a.kamera[f] && !ids.has(a.kamera[f]))
        salah.push(`adegan ${i + 1}: kamera.${f} ${a.kamera[f]}`);
    if (a.kamera && ['two-shot','over-shoulder','shot-reverse'].includes(a.kamera.preset)
        && !(a.kamera.target && (a.kamera.lawan || a.kamera.bahu)))
      salah.push(`adegan ${i + 1}: preset ${a.kamera.preset} butuh kamera.target + kamera.lawan`);
  });
  if (salah.length) { gagal++; console.log(berkas, 'TIDAK VALID:\n -', salah.join('\n -')); }
  else console.log(berkas, 'valid •', n.adegan.length, 'adegan •', total.toFixed(0), 'detik •', n.judul);
}
process.exit(gagal ? 1 : 0);
