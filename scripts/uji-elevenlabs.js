/* Uji ElevenLabs tanpa kunci asli: mock fetch + cache + rencana +
   sinkron durasi + profil/pilih suara + error tidak membocorkan kunci.
   Jalankan: node scripts/uji-elevenlabs.js */
'use strict';
const EL = require('../ui/modul/elevenlabs.js');
let lulus = 0, gagal = 0;
function cek(nama, kondisi, info) {
  if (kondisi) { lulus++; console.log('  ✓ ' + nama); }
  else { gagal++; console.log('  ✗ ' + nama + (info ? ' — ' + info : '')); }
}

(async () => {
  console.log('Profil bawaan & pilih suara otomatis');
  cek('ibu hijab -> perempuan dewasa',
    EL.profilBawaan({ id: 'ibu', nama: 'Ibu', skin: 'lokal-ibu-warung-hijab' }).jenis === 'perempuan-dewasa');
  cek('kakek -> laki tua',
    EL.profilBawaan({ id: 'kakek', skin: 'lokal-kakek-sarung' }).jenis === 'laki-tua');
  cek('anak sd -> anak',
    EL.profilBawaan({ id: 'dimas', skin: 'lokal-anak-sd' }).jenis.startsWith('anak'));
  cek('raka streetwear -> laki muda',
    EL.profilBawaan({ id: 'raka', nama: 'Raka', skin: 'boy-streetwear-hoodie-classic' }).jenis === 'laki-muda');
  const voices = [
    { voice_id: 'v-muda', name: 'Bima', labels: { gender: 'male', age: 'young' } },
    { voice_id: 'v-ibu', name: 'Sari', labels: { gender: 'female', age: 'middle_aged' } },
    { voice_id: 'v-kakek', name: 'Wiryo', labels: { gender: 'male', age: 'old' } },
  ];
  cek('pilih suara ibu dari daftar akun',
    EL.pilihSuaraOtomatis(voices, EL.profilBawaan({ id: 'ibu' })).voice_id === 'v-ibu');
  cek('pilih suara kakek dari daftar akun',
    EL.pilihSuaraOtomatis(voices, EL.profilBawaan({ id: 'kakek' })).voice_id === 'v-kakek');

  console.log('Mock API: tes koneksi, daftar suara, TTS');
  const panggilan = [];
  const mockFetch = async (url, init) => {
    panggilan.push({ url, init });
    if (url.endsWith('/v1/user/subscription'))
      return { ok: true, json: async () => ({ tier: 'creator',
        character_count: 1000, character_limit: 100000 }) };
    if (url.endsWith('/v1/voices'))
      return { ok: true, json: async () => ({ voices }) };
    if (url.includes('/v1/text-to-speech/'))
      return { ok: true, arrayBuffer: async () =>
        new Uint8Array([0xff, 0xfb, 1, 2, 3]).buffer };
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const klien = EL.buatKlien({ apiKey: 'sk-uji-bukan-asli', fetchImpl: mockFetch });
  const tes = await klien.tesKoneksi();
  cek('tes koneksi + sisa kuota', tes.ok && tes.karakterTersisa === 99000);
  cek('daftar suara dari akun', (await klien.daftarSuara()).length === 3);
  const mp3 = await klien.tts({ teks: 'Belum tidur, Ka?', voiceId: 'v-ibu',
    model: 'eleven_multilingual_v2',
    pengaturan: { stability: 0.55, style: 0.25 } });
  cek('TTS mengembalikan audio', mp3.byteLength === 5);
  const ttsCall = panggilan.find(p => p.url.includes('/text-to-speech/v-ibu'));
  cek('header xi-api-key + model + voice_settings terkirim',
    ttsCall.init.headers['xi-api-key'] === 'sk-uji-bukan-asli' &&
    JSON.parse(ttsCall.init.body).model_id === 'eleven_multilingual_v2' &&
    JSON.parse(ttsCall.init.body).voice_settings.stability === 0.55);

  console.log('Error jelas, kunci tidak bocor, tanpa kunci tidak meledak');
  const klien401 = EL.buatKlien({ apiKey: 'sk-rahasia-uji', fetchImpl: async () =>
    ({ ok: false, status: 401, json: async () => ({ detail: { message: 'bad key' } }) }) });
  let pesan401 = '';
  try { await klien401.tesKoneksi(); } catch (e) { pesan401 = e.message; }
  cek('401 -> pesan jelas tanpa kunci',
    /401/.test(pesan401) && !pesan401.includes('sk-rahasia-uji'), pesan401);
  let pesanKosong = '';
  try { await EL.buatKlien({ apiKey: '', fetchImpl: mockFetch }).daftarSuara(); }
  catch (e) { pesanKosong = e.message; }
  cek('tanpa kunci -> pesan isi kunci', /belum diisi/.test(pesanKosong));

  console.log('Cache + rencana + perkiraan kuota');
  const cache = EL.buatCache({ indexedDB: null });
  const naskah = { pemeran: [{ id: 'raka', nama: 'Raka' }, { id: 'ibu', nama: 'Ibu' }],
    adegan: [{ durasi: 6, dialog: [
      { pemeran: 'ibu', teks: 'Belum tidur, Ka?' },
      { pemeran: 'raka', teks: 'Bu... kotak ini masih ada.' },
      { pemeran: 'ibu', teks: 'Belum tidur, Ka?' },   // teks sama -> cache sama
    ] }] };
  const petakan = def => ({ voiceId: def.id === 'ibu' ? 'v-ibu' : 'v-muda',
    pengaturan: EL.profilBawaan(def) });
  let r = EL.rencana(naskah, petakan, EL.MODEL_BAWAAN, new Set());
  cek('rencana: 3 baris, 2 unik digenerate',
    r.baris.length === 3 && r.barisGenerate === 2);
  cek('perkiraan karakter hanya baris unik',
    r.karakterGenerate === 'Belum tidur, Ka?'.length +
      'Bu... kotak ini masih ada.'.length);
  await cache.put(r.unik[0].kunci, mp3);
  cek('cache put/get/has', (await cache.get(r.unik[0].kunci)).byteLength === 5 &&
    await cache.has(r.unik[0].kunci));
  r = EL.rencana(naskah, petakan, EL.MODEL_BAWAAN, await cache.kunciSemua());
  cek('setelah cache: generate tinggal 1 baris', r.barisGenerate === 1);
  cek('kunci cache berubah bila emosi berubah',
    EL.kunciCache({ teks: 'Halo', voiceId: 'v-ibu', pengaturan: { style: 0.2 } }) !==
    EL.kunciCache({ teks: 'Halo', voiceId: 'v-ibu', pengaturan: { style: 0.8 } }));

  console.log('Sinkron durasi mengikuti audio');
  const n2 = JSON.parse(JSON.stringify(naskah));
  const berubah = EL.sesuaikanDurasi(n2, new Map([['0:0', 2.1], ['0:1', 3.4], ['0:2', 2.1]]));
  cek('mulai disusun berurutan + jeda natural',
    berubah && n2.adegan[0].dialog[0].mulai === 0 &&
    Math.abs(n2.adegan[0].dialog[1].mulai - 2.4) < 0.01);
  cek('adegan diperpanjang, ucapan tidak terpotong',
    n2.adegan[0].durasi >= 2.4 + 3.4 + 0.3 + 2.1);

  console.log(`\n${lulus} lulus, ${gagal} gagal`);
  process.exit(gagal ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
