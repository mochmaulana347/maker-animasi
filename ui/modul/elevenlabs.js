/*
 * ElevenLabsMaker — suara dialog ElevenLabs untuk Maker Animasi Kampung.
 *
 * Kunci API TIDAK PERNAH ada di modul/naskah/repo ini: user memasukkannya
 * sendiri lewat panel, app menyimpannya lokal (localStorage WebView di
 * laptop user), dan kunci hanya dikirim sebagai header xi-api-key ke
 * api.elevenlabs.io. Pesan error modul ini tidak pernah memuat kunci.
 *
 * API:
 *   ElevenLabsMaker.MODEL            daftar model yang ditawarkan panel
 *   .profilBawaan(pemeran)           profil suara masuk akal dari id/nama/skin
 *   .pilihSuaraOtomatis(voices, profil)  voice dari akun user yang paling cocok
 *   .kunciCache({teks,voiceId,model,pengaturan})  kunci cache deterministik
 *   .buatKlien({apiKey, fetchImpl?, baseUrl?})
 *       .tesKoneksi()  -> {ok, tier?, karakterTersisa?} (GET subscription)
 *       .daftarSuara() -> [{voice_id,name,labels,preview_url}]
 *       .tts({teks,voiceId,model,pengaturan}) -> ArrayBuffer mp3
 *   .buatCache()  cache lokal IndexedDB (fallback memori): get/put/has/kunci
 *   .rencana(naskah, pemetaanUntuk, model, kunciDiCache:Set)
 *       -> {baris, totalKarakter, karakterGenerate, barisGenerate, barisCache}
 *   .sesuaikanDurasi(naskah, durasiBaris:Map "i:j"->detik) -> boolean berubah
 *   .estimasiDurasi(teks) detik perkiraan bicara natural
 *
 * Tanpa kunci / API gagal: pemanggil menampilkan pesan dan animasi tetap
 * jalan subtitle saja. Modul ini tidak melempar error yang membekukan Play.
 */
(function (global) {
  'use strict';

  const MODEL = [
    { id: 'eleven_multilingual_v2', label: 'Multilingual v2 (paling natural, Indonesia)' },
    { id: 'eleven_flash_v2_5', label: 'Flash v2.5 (cepat, hemat kuota)' },
    { id: 'eleven_turbo_v2_5', label: 'Turbo v2.5 (seimbang)' },
  ];
  const MODEL_BAWAAN = 'eleven_multilingual_v2';
  const jepit = (v, a, b) => Math.max(a, Math.min(b, v));

  // --- profil bawaan per pemeran (bukan voice id karangan: voice dipilih
  // dari daftar suara akun user sendiri yang paling cocok profilnya) ---
  function profilBawaan(pemeran) {
    const s = ((pemeran && (pemeran.id + ' ' + (pemeran.nama || '') + ' ' +
      (pemeran.skin || ''))) || '').toLowerCase();
    const dasar = { stability: 0.55, similarityBoost: 0.8, style: 0.25,
      speakerBoost: true };
    if (/kakek|nenek|grandpa|grandma|tua/.test(s))
      return { ...dasar, jenis: /nenek|grandma/.test(s) ? 'perempuan-tua' : 'laki-tua',
        label: 'tua, pelan, hangat', stability: 0.65, style: 0.15 };
    if (/anak|sd|smp|kecil/.test(s))
      return { ...dasar, jenis: /girl|perempuan/.test(s) ? 'anak-perempuan' : 'anak-laki',
        label: 'anak, cerah', stability: 0.45, style: 0.35 };
    if (/ibu|mbak|perempuan|wanita|girl|female|daster|kerudung|hijab|kasir|baker|farmer/.test(s))
      return { ...dasar, jenis: 'perempuan-dewasa', label: 'perempuan dewasa, hangat' };
    if (/pak|bapak|satpam|ojol|ronda|rt|kantor|petani|warung|mechanic|firefighter/.test(s))
      return { ...dasar, jenis: 'laki-dewasa', label: 'laki-laki dewasa' };
    return { ...dasar, jenis: 'laki-muda', label: 'laki-laki muda' };
  }

  // Skor kecocokan voice akun user dengan profil: label gender/age dari
  // ElevenLabs (labels.gender/age) + kata kunci nama/deskripsi.
  function pilihSuaraOtomatis(voices, profil) {
    if (!Array.isArray(voices) || !voices.length) return null;
    const jenis = (profil && profil.jenis) || 'laki-muda';
    const mauPerempuan = /perempuan|anak-perempuan/.test(jenis);
    const mauTua = /tua/.test(jenis), mauAnak = /anak/.test(jenis);
    let terbaik = null, skorTerbaik = -Infinity;
    for (const v of voices) {
      const labels = v.labels || {};
      const teks = (v.name + ' ' + (v.description || '') + ' ' +
        Object.values(labels).join(' ')).toLowerCase();
      let skor = 0;
      const perempuan = /female|woman|girl/.test(teks);
      const laki = /\bmale\b|\bman\b|\bboy\b/.test(teks);
      if (mauPerempuan ? perempuan : laki) skor += 4;
      if (mauPerempuan ? laki : perempuan) skor -= 4;
      if (mauTua && /old|elderly|senior|grand/.test(teks)) skor += 3;
      if (mauAnak && /young|child|kid|teen/.test(teks)) skor += 3;
      if (!mauTua && !mauAnak && /middle.aged|adult/.test(teks)) skor += 1;
      if (/indonesian|bahasa/.test(teks)) skor += 2;
      if (/narration|conversational|characters/.test(teks)) skor += 1;
      if (skor > skorTerbaik) { skorTerbaik = skor; terbaik = v; }
    }
    return terbaik;
  }

  // Hash deterministik (FNV-1a 64-bit-ish dua jalur) — cukup untuk kunci
  // cache lokal; teks+suara+model+pengaturan sama = tidak generate ulang.
  function hashTeks(s) {
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
    }
    return h1.toString(36) + '-' + h2.toString(36) + '-' + s.length;
  }
  function normalPengaturan(p) {
    p = p || {};
    return {
      stability: jepit(p.stability == null ? 0.55 : +p.stability, 0, 1),
      similarityBoost: jepit(p.similarityBoost == null ? 0.8 : +p.similarityBoost, 0, 1),
      style: jepit(p.style == null ? 0.25 : +p.style, 0, 1),
      speakerBoost: p.speakerBoost !== false,
    };
  }
  function kunciCache(o) {
    const p = normalPengaturan(o.pengaturan);
    return 'el1:' + hashTeks([o.teks || '', o.voiceId || '', o.model || MODEL_BAWAAN,
      p.stability.toFixed(2), p.similarityBoost.toFixed(2), p.style.toFixed(2),
      p.speakerBoost ? 1 : 0].join('|'));
  }
  function estimasiDurasi(teks) {
    const kata = String(teks || '').trim().split(/\s+/).filter(Boolean).length;
    return Math.max(0.8, kata / 2.4 + 0.35);   // ~2,4 kata/detik + napas
  }

  class GalatElevenLabs extends Error {
    constructor(pesan, status) { super(pesan); this.status = status || 0; }
  }
  function pesanGalat(status, badan) {
    if (status === 401) return 'Kunci ElevenLabs ditolak (401). Periksa kunci di panel — ' +
      'pastikan kunci aktif dari elevenlabs.io, tanpa spasi di awal/akhir.';
    if (status === 403) return 'ElevenLabs menolak akses (403): kunci mungkin tidak punya izin ' +
      'text-to-speech, atau kuota/paket tidak mencakup model/suara ini.';
    if (status === 422) return 'ElevenLabs menolak permintaan (422): teks kosong/terlalu panjang ' +
      'atau voice/model tidak dikenal.';
    if (status === 429) return 'Kuota/rate-limit ElevenLabs habis (429). Tunggu sebentar atau ' +
      'periksa sisa kuota di akunmu.';
    const detail = badan && badan.detail
      ? (typeof badan.detail === 'string' ? badan.detail
        : badan.detail.message || badan.detail.status || '') : '';
    return 'ElevenLabs error ' + status + (detail ? ': ' + detail : '') +
      '. Animasi tetap jalan subtitle saja.';
  }

  function buatKlien(opsi) {
    opsi = opsi || {};
    const apiKey = String(opsi.apiKey || '').trim();
    const fetchImpl = opsi.fetchImpl ||
      (typeof fetch !== 'undefined' ? fetch : null);
    const base = (opsi.baseUrl || 'https://api.elevenlabs.io').replace(/\/$/, '');
    async function minta(path, init) {
      if (!apiKey) throw new GalatElevenLabs(
        'Kunci ElevenLabs belum diisi. Isi di panel Suara dialog, lalu Tes koneksi.', 0);
      if (!fetchImpl) throw new GalatElevenLabs(
        'Fetch tidak tersedia di perangkat ini.', 0);
      let res;
      try {
        res = await fetchImpl(base + path, {
          ...init,
          headers: { 'xi-api-key': apiKey, ...(init && init.headers || {}) },
        });
      } catch (e) {
        throw new GalatElevenLabs('Tidak bisa menghubungi ElevenLabs (' +
          (e && e.message || 'jaringan') + '). Periksa internet, lalu coba lagi.', 0);
      }
      if (!res.ok) {
        let badan = null;
        try { badan = await res.json(); } catch (e) { /* badan bukan JSON */ }
        throw new GalatElevenLabs(pesanGalat(res.status, badan), res.status);
      }
      return res;
    }
    return {
      async tesKoneksi() {
        const res = await minta('/v1/user/subscription');
        const j = await res.json().catch(() => ({}));
        const sisa = (j.character_limit != null && j.character_count != null)
          ? Math.max(0, j.character_limit - j.character_count) : null;
        return { ok: true, tier: j.tier || null, karakterTersisa: sisa,
          batasKarakter: j.character_limit != null ? j.character_limit : null };
      },
      async daftarSuara() {
        const res = await minta('/v1/voices');
        const j = await res.json().catch(() => ({}));
        return Array.isArray(j.voices) ? j.voices : [];
      },
      async tts(o) {
        const p = normalPengaturan(o.pengaturan);
        const res = await minta(
          '/v1/text-to-speech/' + encodeURIComponent(o.voiceId) +
          '?output_format=mp3_44100_128', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'audio/mpeg' },
            body: JSON.stringify({
              text: o.teks,
              model_id: o.model || MODEL_BAWAAN,
              voice_settings: {
                stability: p.stability,
                similarity_boost: p.similarityBoost,
                style: p.style,
                use_speaker_boost: p.speakerBoost,
              },
            }),
          });
        return res.arrayBuffer();
      },
    };
  }

  // --- cache lokal: IndexedDB di WebView user; fallback memori (Node/test
  // dan browser tanpa IDB). Isi: ArrayBuffer mp3 per kunciCache. ---
  function buatCache(opsi) {
    opsi = opsi || {};
    const memori = new Map();
    const idb = opsi.indexedDB !== undefined ? opsi.indexedDB
      : (typeof indexedDB !== 'undefined' ? indexedDB : null);
    let dbPromise = null;
    function db() {
      if (!idb) return Promise.resolve(null);
      if (!dbPromise) dbPromise = new Promise(resolve => {
        try {
          const req = idb.open('maker-animasi-suara', 1);
          req.onupgradeneeded = () => req.result.createObjectStore('dialog');
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch (e) { resolve(null); }
      });
      return dbPromise;
    }
    async function transaksi(mode, fn) {
      const d = await db();
      if (!d) return null;
      return new Promise(resolve => {
        try {
          const tx = d.transaction('dialog', mode);
          const req = fn(tx.objectStore('dialog'));
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
          tx.onerror = () => resolve(null);
        } catch (e) { resolve(null); }
      });
    }
    return {
      async get(kunci) {
        if (memori.has(kunci)) return memori.get(kunci);
        const v = await transaksi('readonly', s => s.get(kunci));
        if (v) memori.set(kunci, v);
        return v || null;
      },
      async put(kunci, buffer) {
        memori.set(kunci, buffer);
        await transaksi('readwrite', s => s.put(buffer, kunci));
      },
      async has(kunci) {
        if (memori.has(kunci)) return true;
        const v = await transaksi('readonly', s => s.getKey(kunci));
        return v !== undefined && v !== null;
      },
      async kunciSemua() {
        const dariDb = await transaksi('readonly', s => s.getAllKeys());
        return new Set([...(Array.isArray(dariDb) ? dariDb : []), ...memori.keys()]);
      },
    };
  }

  // Rencana generate: baris dialog + narasi? Dialog saja per pemeran;
  // narasi tetap TTS perangkat kecuali pemeran "narator" dipilih user.
  // pemetaanUntuk(pemeranDef, dialog) -> {voiceId, pengaturan, label}
  function rencana(naskah, pemetaanUntuk, model, kunciDiCache) {
    const baris = [];
    const defPemeran = new Map((naskah.pemeran || []).map(p => [p.id, p]));
    (naskah.adegan || []).forEach((a, i) => {
      (a.dialog || []).forEach((d, j) => {
        if (!d.teks || !String(d.teks).trim()) return;
        const def = defPemeran.get(d.pemeran) || { id: d.pemeran };
        const petakan = pemetaanUntuk(def, d) || {};
        const kunci = kunciCache({ teks: d.teks, voiceId: petakan.voiceId,
          model, pengaturan: petakan.pengaturan });
        baris.push({ adegan: i, dialog: j, pemeran: d.pemeran, teks: d.teks,
          voiceId: petakan.voiceId || null, pengaturan: normalPengaturan(petakan.pengaturan),
          labelSuara: petakan.label || null, kunci,
          karakter: String(d.teks).length,
          diCache: !!(kunciDiCache && kunciDiCache.has(kunci)) });
      });
    });
    const unik = new Map();
    for (const b of baris) if (!unik.has(b.kunci)) unik.set(b.kunci, b);
    const perlu = [...unik.values()].filter(b => !b.diCache);
    return { baris, unik: [...unik.values()],
      totalKarakter: baris.reduce((s, b) => s + b.karakter, 0),
      karakterGenerate: perlu.reduce((s, b) => s + b.karakter, 0),
      barisGenerate: perlu.length,
      barisCache: baris.filter(b => b.diCache).length };
  }

  // Sinkron durasi: durasi dialog mengikuti audio asli; baris tanpa mulai
  // disusun berurutan dengan jeda natural 0,3 dtk; adegan diperpanjang
  // bila audio melewati durasi adegan (tidak memotong ucapan).
  function sesuaikanDurasi(naskah, durasiBaris) {
    let berubah = false;
    (naskah.adegan || []).forEach((a, i) => {
      let kursor = 0;
      (a.dialog || []).forEach((d, j) => {
        const durAudio = durasiBaris.get(i + ':' + j);
        if (d.mulai === undefined) {
          const mulaiBaru = Math.round(kursor * 100) / 100;
          if (d.mulai !== mulaiBaru) { d.mulai = mulaiBaru; berubah = true; }
        }
        if (durAudio && Math.abs((d.durasi || 0) - durAudio) > 0.05) {
          d.durasi = Math.round(durAudio * 100) / 100; berubah = true;
        }
        const akhir = (d.mulai || 0) + (d.durasi || estimasiDurasi(d.teks));
        kursor = Math.max(kursor, akhir + 0.3);
      });
      const perlu = Math.ceil((kursor - 0.3 + 0.25) * 10) / 10;
      if ((a.dialog || []).length && perlu > a.durasi) {
        a.durasi = perlu; berubah = true;
      }
    });
    return berubah;
  }

  const ElevenLabsMaker = { MODEL, MODEL_BAWAAN, profilBawaan,
    pilihSuaraOtomatis, kunciCache, estimasiDurasi, buatKlien, buatCache,
    rencana, sesuaikanDurasi, normalPengaturan, GalatElevenLabs };
  if (typeof module !== 'undefined' && module.exports)
    module.exports = ElevenLabsMaker;
  global.ElevenLabsMaker = ElevenLabsMaker;
})(typeof window !== 'undefined' ? window : globalThis);
