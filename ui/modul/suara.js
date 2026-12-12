/*
 * Suara — modul suara sinematik Maker Animasi Kampung.
 *
 * Semua suara SFX, ambience, dan musik dibuat prosedural dengan Web Audio
 * (oscillator + noise buffer bersama). Tidak ada aset audio eksternal yang
 * dimuat modul ini, kecuali file dialog opsional yang URL-nya diberikan
 * pemanggil ke dialog(). Tanpa AudioContext (mis. di Node untuk unit test)
 * modul tetap hidup sebagai scheduler logika: cooldown, batas sumber aktif,
 * dan status tetap bekerja, hanya tidak ada bunyi.
 *
 * API:
 *   const suara = Suara.buatSuara(opsi?)
 *     opsi: { audioContext?, volume?: {master,musik,sfx,ambience},
 *             batasSumber? (default 24), sekarang? (() => ms, untuk test),
 *             acak? (() => 0..1) }
 *   suara.aturVolume({master,musik,sfx,ambience})   // 0..1, sebagian boleh
 *   suara.aturVolume('sfx', 0.5)                    // atau per kanal
 *   suara.aturPendengar(pos, hadap?)  // pos {x,y,z} | [x,y,z]; hadap radian
 *   suara.langkah(permukaan, pos?, kecepatan?, opsi?) -> boolean dimainkan
 *     permukaan: tanah|aspal|keramik|kayu|rumput|pasir|genangan|beton
 *     opsi: {sumber (id karakter), volume}
 *   suara.kejadian(jenis, pos?, opsi?) -> boolean dimainkan
 *     jenis: gelas-meja | pintu-buka | pintu-tutup | pintu (opsi.aksi)
 *            kursi-geser | kardus | jatuh (opsi.material:
 *            kayu|logam|kaca|plastik|kardus|tanah) | hujan-atap |
 *            payung (opsi.aksi buka|tutup) | kentongan (opsi.pukulan) |
 *            sapu | laci (opsi.aksi buka|tutup) | guntur | tetes
 *     opsi: {sumber, volume, material, aksi, pukulan}
 *   suara.ambience(lokasi, waktu?, cuaca?)  // ganti lapisan latar (fade)
 *     lokasi: kampung|pos-ronda|warung|dalam-rumah|mushola|jalan|
 *             bengkel|minimarket|lapangan|puskesmas|balai-desa
 *     waktu:  pagi|siang|sore|malam
 *     cuaca:  cerah|hujan-ringan|hujan-deras|angin|badai
 *     ambience(null) mematikan ambience. Panggilan dengan lokasi/waktu/
 *     cuaca yang sama tidak me-restart lapisan (anti-tumpuk).
 *   suara.musik(jenis, volume?)  // ceria|hangat|sedih|tegang|tenang|malam|lucu
 *     Tiap mood punya beberapa variasi pola melodi yang berganti tiap
 *     4 bar, pola bass sendiri, dan kerapatan nada sendiri.
 *     musik('tanpa-musik'|'hening'|'mati'|null) = tanpa musik / hening.
 *   suara.ducking(aktif)         // turunkan musik (mis. saat dialog)
 *   suara.dialog(url, pos?, opsi?) -> Promise<boolean>
 *     Muat & putar file suara dialog dari URL bila diberikan; gagal muat =
 *     diam, resolve(false), tanpa error. Musik otomatis di-duck selama
 *     dialog berbunyi. opsi: {volume}
 *   suara.levelDialog() -> 0..1  // level analyser untuk lip-sync mulut
 *   suara.berhentiSemua()        // stop SFX+ambience+musik+dialog (adegan selesai)
 *   suara.status() -> {adaAudio, volume, pendengar, sumberAktif, batasSumber,
 *                      dimainkan, ditolakCooldown, ditolakPenuh, ambience,
 *                      musik, ducking, dialogBerbunyi}
 *
 * Scheduler terpusat anti-tumpuk: setiap bunyi lewat satu gerbang dengan
 * cooldown per (jenis + sumber) dan batas sumber aktif bersama, jadi event
 * langkah/kejadian yang meledak di frame yang sama tidak menumpuk jadi
 * distorsi. Posisi memakai PannerNode bila tersedia; bila tidak, volume
 * dihitung dari jarak ke pendengar.
 */
(function (global) {
  'use strict';

  const jepit = (v, a, b) => Math.max(a, Math.min(b, v));
  const PERMUKAAN = ['tanah', 'aspal', 'keramik', 'kayu', 'rumput',
    'pasir', 'genangan', 'beton'];
  const KEJADIAN = ['gelas-meja', 'pintu-buka', 'pintu-tutup', 'pintu',
    'kursi-geser', 'kardus', 'jatuh', 'hujan-atap', 'payung', 'kentongan',
    'sapu', 'laci', 'guntur', 'tetes'];
  const MOOD = ['ceria', 'hangat', 'sedih', 'tegang', 'tenang', 'malam', 'lucu'];
  const LOKASI = ['kampung', 'pos-ronda', 'warung', 'dalam-rumah', 'mushola',
    'jalan', 'bengkel', 'minimarket', 'lapangan', 'puskesmas', 'balai-desa'];
  // alias nama panggung -> lokasi ambience
  const ALIAS_LOKASI = { 'jalan-kampung': 'kampung', 'warung-kopi': 'warung',
    rumah: 'dalam-rumah', balai: 'balai-desa', klinik: 'puskesmas' };

  // Cooldown (ms) per jenis: bunyi yang sama dari sumber yang sama tidak
  // boleh berulang lebih cepat dari ini.
  const COOLDOWN = {
    langkah: 90, 'gelas-meja': 180, 'pintu-buka': 400, 'pintu-tutup': 400,
    'kursi-geser': 350, kardus: 250, jatuh: 200, 'hujan-atap': 1500,
    payung: 500, kentongan: 120, sapu: 300, laci: 350, guntur: 4000,
    tetes: 250, dialog: 0,
  };

  function normalPos(pos) {
    if (!pos) return null;
    if (Array.isArray(pos)) return { x: pos[0] || 0, y: pos[1] || 0, z: pos[2] || 0 };
    return { x: pos.x || 0, y: pos.y || 0, z: pos.z || 0 };
  }

  // Tiap mood: progresi akor, 3 variasi pola melodi (berganti tiap
  // 4 bar supaya tidak monoton), pola bass per bar, kerapatan melodi
  // (peluang nada bunyi per langkah 1/8), dan warna tambahan:
  // harmoni (nada kelima samar), arpeggio akor, denyut bass (tegang).
  const PROGRESI_MOOD = {
    ceria:  { akar: 261.63, tempo: 132, jenis: 'triangle', rapat: 0.9,
      akor: [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7]],
      pola: [[12, 16, 19, 16, 17, 16, 14, 12],
             [19, 16, 17, 19, 21, 19, 16, 14],
             [12, 12, 16, 19, 17, 14, 12, 14]],
      bass: [0, 7, 0, 7], harmoni: 0.35 },
    hangat: { akar: 220, tempo: 84, jenis: 'sine', rapat: 0.75,
      akor: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]],
      pola: [[12, 14, 16, 14, 12, 9, 12, 7],
             [16, 14, 12, 14, 9, 12, 14, 12],
             [12, 9, 12, 16, 14, 12, 9, 7]],
      bass: [0, 0, 7, 7], arpeggio: 0.3 },
    sedih:  { akar: 196, tempo: 66, jenis: 'sine', rapat: 0.55,
      akor: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]],
      pola: [[12, 10, 8, 10, 7, 8, 3, 7],
             [15, 12, 10, 12, 8, 10, 7, 8],
             [12, 12, 10, 8, 10, 7, 8, 3]],
      bass: [0, 0, 0, 7], padPanjang: true },
    tegang: { akar: 146.83, tempo: 96, jenis: 'triangle', rapat: 0.7,
      akor: [[0, 3, 6], [0, 3, 6], [1, 4, 7], [0, 3, 6]],
      pola: [[12, 12, 13, 12, 6, 6, 12, 13],
             [18, 18, 13, 12, 18, 13, 12, 12],
             [12, 13, 12, 13, 6, 13, 12, 6]],
      bass: [0, 0, 0, 0], denyut: true },
    tenang: { akar: 246.94, tempo: 60, jenis: 'sine', rapat: 0.6,
      akor: [[0, 4, 7, 11], [5, 9, 12, 16], [9, 12, 16], [7, 11, 14]],
      pola: [[16, 14, 12, 14, 11, 12, 7, 11],
             [12, 16, 19, 16, 14, 12, 11, 12],
             [11, 12, 14, 12, 16, 14, 12, 11]],
      bass: [0, 7, 0, 7], arpeggio: 0.45 },
    malam:  { akar: 220, tempo: 58, jenis: 'sine', rapat: 0.42,
      akor: [[0, 3, 7, 10], [8, 12, 15], [5, 8, 12], [7, 10, 14]],
      pola: [[19, 15, 12, 15, 10, 12, 7, 10],
             [12, 15, 19, 15, 17, 15, 12, 10],
             [15, 12, 10, 12, 15, 10, 7, 12]],
      bass: [0, 0, 7, 0], padPanjang: true, lonceng: true },
    lucu:   { akar: 293.66, tempo: 148, jenis: 'square', rapat: 0.92,
      akor: [[0, 4, 7], [7, 11, 14], [5, 9, 12], [7, 11, 14]],
      pola: [[12, 19, 16, 19, 21, 19, 16, 14],
             [24, 19, 21, 19, 16, 19, 14, 16],
             [12, 16, 19, 16, 14, 17, 19, 16]],
      bass: [0, 7, 5, 7], harmoni: 0.25 },
  };

  function buatSuara(opsi) {
    opsi = opsi || {};
    const sekarang = opsi.sekarang || (() => Date.now());
    const acak = opsi.acak || Math.random;
    const batasSumber = Math.max(4, opsi.batasSumber || 24);

    let ctx = opsi.audioContext || null;
    if (!ctx && typeof window !== 'undefined') {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) { try { ctx = new AC(); } catch (e) { ctx = null; } }
    }

    const volume = { master: 0.9, musik: 0.5, sfx: 0.9, ambience: 0.6 };
    if (opsi.volume) for (const k in volume)
      if (opsi.volume[k] != null) volume[k] = jepit(opsi.volume[k], 0, 1);

    let pendengar = { x: 0, y: 1.6, z: 0 };
    let hadapPendengar = 0;

    // --- bus audio: master <- musik / sfx / ambience / dialog ---
    let bus = null;           // {master, musik, sfx, ambience, dialog, analyser}
    let noisePool = [];       // buffer noise bersama (pooling, dibuat sekali)
    if (ctx) {
      const buatGain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
      bus = {
        master: buatGain(volume.master),
        musik: buatGain(volume.musik),
        sfx: buatGain(volume.sfx),
        ambience: buatGain(volume.ambience),
        dialog: buatGain(1),
        analyser: ctx.createAnalyser ? ctx.createAnalyser() : null,
      };
      bus.master.connect(ctx.destination);
      bus.musik.connect(bus.master);
      bus.sfx.connect(bus.master);
      bus.ambience.connect(bus.master);
      if (bus.analyser) {
        bus.analyser.fftSize = 512;
        bus.dialog.connect(bus.analyser);
        bus.analyser.connect(bus.master);
      } else bus.dialog.connect(bus.master);
      // Pool noise: satu buffer putih + satu cokelat (lowpass terintegrasi),
      // dipakai ulang semua bunyi derau — tidak alokasi buffer per bunyi.
      const dur = 2, n = Math.floor(ctx.sampleRate * dur);
      for (let jenis = 0; jenis < 2; jenis++) {
        const buf = ctx.createBuffer(1, n, ctx.sampleRate);
        const d = buf.getChannelData(0);
        let cokelat = 0;
        for (let i = 0; i < n; i++) {
          const putih = acak() * 2 - 1;
          if (jenis === 0) d[i] = putih;
          else { cokelat = (cokelat + 0.02 * putih) / 1.02; d[i] = cokelat * 3.5; }
        }
        noisePool.push(buf);
      }
    }

    // --- scheduler terpusat anti-tumpuk ---
    const cooldownSampai = new Map();  // "jenis|sumber" -> ms boleh lagi
    let aktif = [];                    // {selesaiMs, henti()} sumber berbunyi
    let dimainkan = 0, ditolakCooldown = 0, ditolakPenuh = 0;

    function bersihkanAktif() {
      const t = sekarang();
      aktif = aktif.filter(a => a.selesaiMs > t);
    }
    // Gerbang tunggal semua bunyi. prioritas >= 2 (dialog/kentongan/guntur)
    // boleh melewati batas sumber, tapi tidak melewati cooldown.
    function bolehJadwal(jenis, sumber, durasiMs, prioritas) {
      bersihkanAktif();
      const kunci = jenis + '|' + (sumber || 'umum');
      const t = sekarang();
      if (t < (cooldownSampai.get(kunci) || 0)) { ditolakCooldown++; return false; }
      if (aktif.length >= batasSumber && (prioritas || 0) < 2) {
        ditolakPenuh++; return false;
      }
      cooldownSampai.set(kunci,
        t + (COOLDOWN[jenis] != null ? COOLDOWN[jenis] : 150));
      aktif.push({ selesaiMs: t + Math.max(30, durasiMs || 300), henti: [] });
      dimainkan++;
      return true;
    }
    function catatHenti(fn) {           // kaitkan stop ke entri aktif terakhir
      if (aktif.length) aktif[aktif.length - 1].henti.push(fn);
    }

    // --- spatial: PannerNode bila ada, else gain jarak manual ---
    function simpulPosisi(pos, tujuan) {
      if (!ctx) return null;
      const p = normalPos(pos);
      if (p && ctx.createPanner) {
        const pan = ctx.createPanner();
        pan.panningModel = 'HRTF';
        pan.distanceModel = 'inverse';
        pan.refDistance = 2.5;
        pan.maxDistance = 60;
        pan.rolloffFactor = 1.1;
        if (pan.positionX) {
          pan.positionX.value = p.x; pan.positionY.value = p.y;
          pan.positionZ.value = p.z;
        } else if (pan.setPosition) pan.setPosition(p.x, p.y, p.z);
        pan.connect(tujuan);
        return pan;
      }
      const g = ctx.createGain();
      if (p) {
        const d = Math.hypot(p.x - pendengar.x, p.y - pendengar.y, p.z - pendengar.z);
        g.gain.value = jepit(2.5 / (2.5 + d), 0.02, 1);
      }
      g.connect(tujuan);
      return g;
    }

    // --- primitif sintesis ---
    // Envelope gain sederhana: serang cepat, luruh eksponensial.
    function selubung(gainNode, t0, puncak, durasi, serang) {
      const g = gainNode.gain;
      g.setValueAtTime(0.0001, t0);
      g.linearRampToValueAtTime(Math.max(0.0002, puncak), t0 + (serang || 0.005));
      g.exponentialRampToValueAtTime(0.0001, t0 + durasi);
    }
    let tundaSintesis = 0; // offset jadwal (render offline): semua bunyi digeser
    function nada(o) {  // {freq, freqAkhir, jenis, durasi, volume, tunda, tujuan, pos}
      if (!ctx) return;
      const t0 = ctx.currentTime + tundaSintesis + (o.tunda || 0);
      const osc = ctx.createOscillator();
      osc.type = o.jenis || 'sine';
      osc.frequency.setValueAtTime(o.freq, t0);
      if (o.freqAkhir) osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, o.freqAkhir), t0 + o.durasi);
      const g = ctx.createGain();
      selubung(g, t0, o.volume || 0.2, o.durasi, o.serang);
      osc.connect(g);
      g.connect(simpulPosisi(o.pos, o.tujuan || bus.sfx));
      osc.start(t0); osc.stop(t0 + o.durasi + 0.05);
      catatHenti(() => { try { osc.stop(); } catch (e) { /* sudah berhenti */ } });
    }
    function derau(o) { // {filter, freq, freqAkhir, q, durasi, volume, tunda, tujuan, pos, cokelat}
      if (!ctx) return;
      const t0 = ctx.currentTime + tundaSintesis + (o.tunda || 0);
      const src = ctx.createBufferSource();
      src.buffer = noisePool[o.cokelat ? 1 : 0];
      src.loop = true;
      src.playbackRate.value = 0.85 + acak() * 0.3;
      const f = ctx.createBiquadFilter();
      f.type = o.filter || 'bandpass';
      f.frequency.setValueAtTime(o.freq || 800, t0);
      if (o.freqAkhir) f.frequency.exponentialRampToValueAtTime(
        Math.max(30, o.freqAkhir), t0 + o.durasi);
      f.Q.value = o.q || 0.9;
      const g = ctx.createGain();
      selubung(g, t0, o.volume || 0.2, o.durasi, o.serang);
      src.connect(f); f.connect(g);
      g.connect(simpulPosisi(o.pos, o.tujuan || bus.sfx));
      src.start(t0, acak() * 1.5); src.stop(t0 + o.durasi + 0.05);
      catatHenti(() => { try { src.stop(); } catch (e) { /* sudah berhenti */ } });
    }
    // Ketuk: nada rendah jatuh + hentakan derau — dasar impact/langkah keras.
    function ketuk(o) {
      nada({ freq: o.freq, freqAkhir: o.freq * 0.55, jenis: 'sine',
        durasi: o.durasi, volume: o.volume, tunda: o.tunda, pos: o.pos });
      derau({ filter: 'lowpass', freq: o.freq * 6, durasi: Math.min(0.09, o.durasi),
        volume: o.volume * 0.7, tunda: o.tunda, pos: o.pos });
    }
    const goyang = (dasar, persen) => dasar * (1 + (acak() * 2 - 1) * (persen || 0.08));

    // --- langkah kaki per permukaan ---
    const RESEP_LANGKAH = {
      tanah:    v => { ketuk({ freq: goyang(85), durasi: 0.13, volume: 0.32 * v, pos: P });
                       derau({ filter: 'lowpass', freq: 420, durasi: 0.1, volume: 0.14 * v, pos: P, cokelat: 1 }); },
      aspal:    v => { derau({ filter: 'bandpass', freq: goyang(1500), q: 0.7, durasi: 0.07, volume: 0.2 * v, pos: P });
                       ketuk({ freq: goyang(110), durasi: 0.09, volume: 0.18 * v, pos: P }); },
      keramik:  v => { nada({ freq: goyang(2100), jenis: 'triangle', durasi: 0.06, volume: 0.1 * v, pos: P });
                       derau({ filter: 'highpass', freq: 3200, durasi: 0.05, volume: 0.12 * v, pos: P }); },
      kayu:     v => { ketuk({ freq: goyang(190), durasi: 0.16, volume: 0.3 * v, pos: P });
                       nada({ freq: goyang(520), jenis: 'triangle', durasi: 0.09, volume: 0.07 * v, pos: P }); },
      rumput:   v => { derau({ filter: 'bandpass', freq: goyang(2600), q: 0.5, durasi: 0.14, volume: 0.13 * v, pos: P, serang: 0.03 }); },
      pasir:    v => { derau({ filter: 'bandpass', freq: goyang(3400), q: 0.45, durasi: 0.17, volume: 0.15 * v, pos: P, serang: 0.04 }); },
      genangan: v => { derau({ filter: 'bandpass', freq: goyang(1100, 0.2), freqAkhir: 500, q: 1.4, durasi: 0.2, volume: 0.26 * v, pos: P });
                       nada({ freq: goyang(700, 0.25), freqAkhir: 300, durasi: 0.14, volume: 0.08 * v, pos: P }); },
      beton:    v => { ketuk({ freq: goyang(140), durasi: 0.1, volume: 0.24 * v, pos: P });
                       derau({ filter: 'highpass', freq: 2400, durasi: 0.04, volume: 0.08 * v, pos: P }); },
    };
    let P = null; // posisi bunyi yang sedang disintesis (resep langkah)
    function langkah(permukaan, pos, kecepatan, opsiLangkah) {
      opsiLangkah = opsiLangkah || {};
      const nama = PERMUKAAN.includes(permukaan) ? permukaan : 'tanah';
      const v = jepit(0.35 + Math.abs(kecepatan == null ? 1.5 : kecepatan) / 3.2, 0.3, 1.25)
        * (opsiLangkah.volume == null ? 1 : jepit(opsiLangkah.volume, 0, 1.5));
      if (!bolehJadwal('langkah', opsiLangkah.sumber || nama, 220, 0)) return false;
      P = pos || null; tundaSintesis = opsiLangkah.tunda || 0;
      RESEP_LANGKAH[nama](v);
      P = null; tundaSintesis = 0;
      return true;
    }

    // --- bunyi objek / kejadian ---
    function sintesisKejadian(jenis, pos, o) {
      const v = o.volume == null ? 1 : jepit(o.volume, 0, 1.5);
      switch (jenis) {
        case 'gelas-meja':
          nada({ freq: goyang(3200, 0.04), jenis: 'sine', durasi: 0.35, volume: 0.16 * v, pos });
          nada({ freq: goyang(4750, 0.04), jenis: 'sine', durasi: 0.2, volume: 0.06 * v, pos });
          ketuk({ freq: 240, durasi: 0.07, volume: 0.12 * v, pos });
          break;
        case 'pintu-buka': case 'pintu-tutup': {
          const tutup = jenis === 'pintu-tutup';
          // engsel: nada gesek naik-turun pelan
          nada({ freq: tutup ? 900 : 620, freqAkhir: tutup ? 540 : 980,
            jenis: 'sawtooth', durasi: 0.45, volume: 0.035 * v, pos, serang: 0.08 });
          derau({ filter: 'bandpass', freq: 700, freqAkhir: 1100, q: 6,
            durasi: 0.45, volume: 0.05 * v, pos, serang: 0.08 });
          if (tutup) ketuk({ freq: 95, durasi: 0.18, volume: 0.4 * v, pos, tunda: 0.42 });
          else nada({ freq: 1500, jenis: 'square', durasi: 0.04, volume: 0.05 * v, pos });
          break;
        }
        case 'kursi-geser':
          derau({ filter: 'bandpass', freq: goyang(480), freqAkhir: 380, q: 4,
            durasi: 0.4, volume: 0.16 * v, pos, serang: 0.05 });
          nada({ freq: goyang(210), freqAkhir: 170, jenis: 'sawtooth',
            durasi: 0.38, volume: 0.03 * v, pos, serang: 0.05 });
          break;
        case 'kardus':
          derau({ filter: 'bandpass', freq: goyang(900, 0.25), q: 0.8,
            durasi: 0.22, volume: 0.22 * v, pos, serang: 0.02 });
          derau({ filter: 'bandpass', freq: goyang(1500, 0.3), q: 1.2,
            durasi: 0.16, volume: 0.14 * v, pos, tunda: 0.09, serang: 0.02 });
          ketuk({ freq: 75, durasi: 0.14, volume: 0.2 * v, pos });
          break;
        case 'jatuh': {
          const m = o.material || 'kayu';
          if (m === 'kaca') {
            for (let i = 0; i < 5; i++)
              nada({ freq: goyang(3400, 0.35), durasi: 0.3, volume: 0.1 * v,
                pos, tunda: i * 0.045 + acak() * 0.03 });
            derau({ filter: 'highpass', freq: 4500, durasi: 0.25, volume: 0.14 * v, pos });
          } else if (m === 'logam') {
            [1240, 1870, 2630].forEach((f, i) =>
              nada({ freq: goyang(f, 0.05), durasi: 0.55 - i * 0.12,
                volume: 0.13 * v, pos }));
            ketuk({ freq: 160, durasi: 0.12, volume: 0.2 * v, pos });
          } else if (m === 'plastik') {
            ketuk({ freq: goyang(420), durasi: 0.1, volume: 0.22 * v, pos });
            ketuk({ freq: goyang(380), durasi: 0.09, volume: 0.14 * v, pos, tunda: 0.16 });
          } else if (m === 'kardus') {
            sintesisKejadian('kardus', pos, o);
          } else if (m === 'tanah') {
            ketuk({ freq: 62, durasi: 0.22, volume: 0.42 * v, pos });
            derau({ filter: 'lowpass', freq: 300, durasi: 0.18, volume: 0.18 * v, pos, cokelat: 1 });
          } else { // kayu
            ketuk({ freq: goyang(170), durasi: 0.18, volume: 0.38 * v, pos });
            ketuk({ freq: goyang(150), durasi: 0.14, volume: 0.2 * v, pos, tunda: 0.13 });
          }
          break;
        }
        case 'hujan-atap':
          derau({ filter: 'bandpass', freq: 2600, q: 0.4, durasi: 1.4,
            volume: 0.14 * v, pos, serang: 0.25 });
          derau({ filter: 'highpass', freq: 5200, durasi: 1.4,
            volume: 0.05 * v, pos, serang: 0.25 });
          break;
        case 'payung': {
          const buka = o.aksi !== 'tutup';
          derau({ filter: 'bandpass', freq: buka ? 900 : 1400,
            freqAkhir: buka ? 2200 : 700, q: 0.7, durasi: 0.3,
            volume: 0.2 * v, pos, serang: 0.03 });
          nada({ freq: 1800, jenis: 'square', durasi: 0.03, volume: 0.06 * v,
            pos, tunda: buka ? 0.26 : 0.05 });
          break;
        }
        case 'kentongan': {
          const pukulan = jepit(Math.round(o.pukulan || 3), 1, 12);
          for (let i = 0; i < pukulan; i++) {
            const t = i * 0.32;
            nada({ freq: goyang(680, 0.03), freqAkhir: 430, jenis: 'triangle',
              durasi: 0.22, volume: 0.34 * v, pos, tunda: t });
            nada({ freq: goyang(1020, 0.03), jenis: 'sine', durasi: 0.12,
              volume: 0.12 * v, pos, tunda: t });
            derau({ filter: 'bandpass', freq: 1800, q: 2, durasi: 0.04,
              volume: 0.1 * v, pos, tunda: t });
          }
          break;
        }
        case 'sapu':
          for (let i = 0; i < 3; i++)
            derau({ filter: 'bandpass', freq: goyang(2100, 0.15), q: 0.6,
              durasi: 0.32, volume: 0.11 * v, pos, tunda: i * 0.42, serang: 0.09 });
          break;
        case 'laci': {
          const buka = o.aksi !== 'tutup';
          derau({ filter: 'bandpass', freq: buka ? 520 : 640,
            freqAkhir: buka ? 700 : 460, q: 2.5, durasi: 0.38,
            volume: 0.13 * v, pos, serang: 0.04 });
          ketuk({ freq: 130, durasi: 0.1, volume: (buka ? 0.12 : 0.3) * v,
            pos, tunda: 0.36 });
          break;
        }
        case 'guntur':
          derau({ filter: 'lowpass', freq: 220, freqAkhir: 60, durasi: 2.6,
            volume: 0.5 * v, pos, cokelat: 1, serang: 0.06 });
          derau({ filter: 'bandpass', freq: 900, freqAkhir: 200, q: 0.6,
            durasi: 0.5, volume: 0.16 * v, pos, serang: 0.01 });
          break;
        case 'tetes':
          nada({ freq: goyang(1500, 0.2), freqAkhir: 700, durasi: 0.12,
            volume: 0.14 * v, pos });
          break;
        default:
          ketuk({ freq: 160, durasi: 0.15, volume: 0.25 * v, pos });
      }
    }
    const DURASI_KEJADIAN = { 'gelas-meja': 400, 'pintu-buka': 550,
      'pintu-tutup': 650, 'kursi-geser': 450, kardus: 350, jatuh: 650,
      'hujan-atap': 1500, payung: 400, kentongan: 1200, sapu: 1300,
      laci: 500, guntur: 2700, tetes: 200 };
    function kejadian(jenis, pos, opsiKejadian) {
      opsiKejadian = opsiKejadian || {};
      let nama = jenis;
      if (nama === 'pintu') nama = opsiKejadian.aksi === 'tutup' ? 'pintu-tutup' : 'pintu-buka';
      if (!KEJADIAN.includes(nama)) nama = 'jatuh';
      const prioritas = (nama === 'kentongan' || nama === 'guntur') ? 2 : 1;
      const durasi = nama === 'kentongan'
        ? jepit(Math.round(opsiKejadian.pukulan || 3), 1, 12) * 320 + 250
        : (DURASI_KEJADIAN[nama] || 400);
      if (!bolehJadwal(nama, opsiKejadian.sumber || nama, durasi, prioritas))
        return false;
      tundaSintesis = opsiKejadian.tunda || 0;
      sintesisKejadian(nama, pos || null, opsiKejadian);
      tundaSintesis = 0;
      return true;
    }

    // --- ambience berlapis per lokasi / waktu / cuaca ---
    let ambienceAktif = null;   // {lokasi, waktu, cuaca, gain, timer[], henti[]}
    function timerAcak(minMs, maksMs, fn) {
      let id = null, mati = false;
      const jadwal = () => {
        id = setTimeout(() => { if (!mati) { fn(); jadwal(); } },
          minMs + acak() * (maksMs - minMs));
        if (id && id.unref) id.unref();
      };
      jadwal();
      return () => { mati = true; if (id) clearTimeout(id); };
    }
    function lapisanDerau(gainTujuan, o) {  // loop derau terfilter + LFO pelan
      if (!ctx) return () => {};
      const src = ctx.createBufferSource();
      src.buffer = noisePool[o.cokelat ? 1 : 0];
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = o.filter || 'lowpass';
      f.frequency.value = o.freq || 600;
      f.Q.value = o.q || 0.6;
      const g = ctx.createGain();
      g.gain.value = o.volume;
      src.connect(f); f.connect(g); g.connect(gainTujuan);
      let lfo = null;
      if (o.lfoHz) {
        lfo = ctx.createOscillator();
        lfo.frequency.value = o.lfoHz;
        const lg = ctx.createGain();
        lg.gain.value = o.volume * (o.lfoDalam || 0.5);
        lfo.connect(lg); lg.connect(g.gain);
        lfo.start();
      }
      src.start(0, acak() * 1.5);
      return () => { try { src.stop(); } catch (e) {} if (lfo) try { lfo.stop(); } catch (e) {} };
    }
    function hentikanAmbience(fadeMs) {
      if (!ambienceAktif) return;
      const lama = ambienceAktif;
      ambienceAktif = null;
      lama.timer.forEach(h => h());
      if (ctx && lama.gain) {
        const t = ctx.currentTime;
        lama.gain.gain.cancelScheduledValues(t);
        lama.gain.gain.setValueAtTime(lama.gain.gain.value, t);
        lama.gain.gain.linearRampToValueAtTime(0.0001, t + fadeMs / 1000);
        const id = setTimeout(() => lama.henti.forEach(h => h()), fadeMs + 60);
        if (id.unref) id.unref();
      } else lama.henti.forEach(h => h());
    }
    // Dengung nada kontinu (kompresor, AC/kulkas, kipas): oscillator +
    // gain + LFO amplitudo pelan. Kembalikan fungsi stop.
    function lapisanNada(gainTujuan, o) {
      if (!ctx) return () => {};
      const osc = ctx.createOscillator();
      osc.type = o.jenis || 'sine';
      osc.frequency.value = o.freq;
      const g = ctx.createGain();
      g.gain.value = o.volume;
      osc.connect(g); g.connect(gainTujuan);
      let lfo = null;
      if (o.lfoHz) {
        lfo = ctx.createOscillator();
        lfo.frequency.value = o.lfoHz;
        const lg = ctx.createGain();
        lg.gain.value = o.volume * (o.lfoDalam || 0.5);
        lfo.connect(lg); lg.connect(g.gain);
        lfo.start();
      }
      osc.start();
      return () => { try { osc.stop(); } catch (e) {} if (lfo) try { lfo.stop(); } catch (e) {} };
    }
    function ambience(lokasi, waktu, cuaca) {
      lokasi = ALIAS_LOKASI[lokasi] || lokasi;
      waktu = waktu || 'siang';
      cuaca = cuaca || 'cerah';
      // anti-tumpuk: lapisan yang sama persis tidak di-restart (fade ulang
      // tiap adegan yang sama hanya membuat ambience berdenyut)
      if (lokasi && ambienceAktif && ambienceAktif.lokasi === lokasi &&
          ambienceAktif.waktu === waktu && ambienceAktif.cuaca === cuaca)
        return true;
      hentikanAmbience(1100);
      if (!lokasi) return false;
      const malam = waktu === 'malam';
      const hujan = cuaca === 'hujan-ringan' || cuaca === 'hujan-deras' || cuaca === 'badai';
      const deras = cuaca === 'hujan-deras' || cuaca === 'badai';
      const lapisan = { lokasi, waktu, cuaca, gain: null, timer: [], henti: [] };
      ambienceAktif = lapisan;
      if (!ctx) return true;
      const g = ctx.createGain();
      g.gain.value = 0.0001;
      g.connect(bus.ambience);
      // crossfade halus: lapisan lama memudar 1,1 dtk, baru naik 1,8 dtk
      g.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.8);
      lapisan.gain = g;
      const tambah = h => lapisan.henti.push(h);
      const berkala = (min, maks, fn) => lapisan.timer.push(timerAcak(min, maks, fn));
      const bunyiLatar = (jenis, vol) => {
        if (bolehJadwal(jenis, 'ambience', 400, 0))
          sintesisKejadian(jenis, null, { volume: vol });
      };
      // --- potongan latar yang dipakai beberapa lokasi ---
      const burung = () => {
        const dasar = 2400 + acak() * 1400;
        for (let i = 0; i < 2 + Math.floor(acak() * 3); i++)
          nada({ freq: dasar * (1 + acak() * 0.25),
            freqAkhir: dasar * (0.8 + acak() * 0.4), durasi: 0.11,
            volume: 0.045, tunda: i * 0.16, tujuan: g });
      };
      const kendaraanJauh = () =>
        derau({ filter: 'bandpass', freq: 320, freqAkhir: 180, q: 0.8,
          durasi: 3.2, volume: 0.07, tujuan: g, cokelat: 1, serang: 1.2 });
      const jangkrik = () => {
        for (let i = 0; i < 4; i++)
          nada({ freq: 4300 + acak() * 500, durasi: 0.05, volume: 0.022,
            tunda: i * 0.09, tujuan: g });
      };
      const udaraDesa = vol => tambah(lapisanDerau(g, { freq: 380,
        volume: vol, cokelat: 1, lfoHz: 0.07, lfoDalam: 0.5 }));

      if (lokasi === 'kampung' || lokasi === 'jalan') {
        udaraDesa(0.028);
        if (!malam && !hujan) berkala(1800, 5200, burung);
        berkala(9000, 22000, kendaraanJauh);
      }
      if (lokasi === 'pos-ronda' || (malam && lokasi === 'kampung')) {
        tambah(lapisanDerau(g, { freq: 300, volume: 0.02, cokelat: 1 }));
        berkala(500, 1100, jangkrik);
      }
      if (lokasi === 'warung') {
        tambah(lapisanDerau(g, { freq: 520, volume: 0.035, cokelat: 1,
          lfoHz: 0.13, lfoDalam: 0.4 }));                    // gumam ruangan
        berkala(3500, 9000, () => bunyiLatar('gelas-meja', 0.35)); // gelas samar
        berkala(7000, 16000, () => bunyiLatar('kursi-geser', 0.3));
      }
      if (lokasi === 'dalam-rumah') {
        tambah(lapisanDerau(g, { filter: 'bandpass', freq: 240, q: 1.1,
          volume: 0.05, cokelat: 1, lfoHz: 0.9, lfoDalam: 0.25 })); // kipas
        berkala(950, 1050, () =>                             // jam dinding
          nada({ freq: 1900, jenis: 'square', durasi: 0.025, volume: 0.018, tujuan: g }));
      }
      if (lokasi === 'mushola') {
        tambah(lapisanDerau(g, { freq: 260, volume: 0.014, cokelat: 1 }));
        berkala(14000, 30000, () =>                          // nada tenang sangat samar
          nada({ freq: 392, durasi: 2.4, volume: 0.016, tujuan: g, serang: 0.8 }));
      }
      if (lokasi === 'bengkel') {
        // dengung kompresor: nada dasar + harmonik, berdenyut pelan
        tambah(lapisanNada(g, { freq: 55, jenis: 'triangle', volume: 0.05,
          lfoHz: 0.35, lfoDalam: 0.45 }));
        tambah(lapisanNada(g, { freq: 110, volume: 0.022, lfoHz: 0.35, lfoDalam: 0.4 }));
        tambah(lapisanDerau(g, { freq: 420, volume: 0.03, cokelat: 1,
          lfoHz: 0.2, lfoDalam: 0.4 }));                    // udara bengkel
        berkala(4000, 11000, () => {                         // ketukan jauh (palu/kunci)
          const n = 2 + Math.floor(acak() * 3);
          for (let i = 0; i < n; i++) {
            nada({ freq: goyang(950, 0.15), jenis: 'triangle', durasi: 0.09,
              volume: 0.05, tunda: i * (0.28 + acak() * 0.2), tujuan: g });
            nada({ freq: goyang(2100, 0.1), durasi: 0.05, volume: 0.02,
              tunda: i * 0.3, tujuan: g });
          }
        });
        berkala(9000, 20000, () =>                           // desis udara bertekanan
          derau({ filter: 'highpass', freq: 3800, durasi: 0.7,
            volume: 0.045, tujuan: g, serang: 0.08 }));
        berkala(14000, 30000, () => bunyiLatar('jatuh', 0.25)); // alat jatuh samar
      }
      if (lokasi === 'minimarket') {
        // dengung AC + kulkas minuman
        tambah(lapisanNada(g, { freq: 100, volume: 0.028, lfoHz: 0.12, lfoDalam: 0.3 }));
        tambah(lapisanNada(g, { freq: 200, volume: 0.01 }));
        tambah(lapisanDerau(g, { freq: 700, volume: 0.02, cokelat: 1,
          lfoHz: 0.1, lfoDalam: 0.35 }));                   // hembusan AC
        berkala(8000, 20000, () => {                         // bel pintu dua nada
          nada({ freq: 1568, durasi: 0.5, volume: 0.05, tujuan: g });
          nada({ freq: 1175, durasi: 0.7, volume: 0.045, tunda: 0.22, tujuan: g });
        });
        berkala(6000, 15000, () =>                           // bunyi kasir "tit"
          nada({ freq: 2093, jenis: 'square', durasi: 0.07, volume: 0.02, tujuan: g }));
        berkala(5000, 12000, () => bunyiLatar('kardus', 0.18)); // rak/stok samar
      }
      if (lokasi === 'lapangan') {
        udaraDesa(0.03);
        tambah(lapisanDerau(g, { filter: 'bandpass', freq: 520, q: 0.6,
          volume: 0.035, cokelat: 1, lfoHz: 0.09, lfoDalam: 0.7 })); // angin rumput
        if (!malam && !hujan) berkala(2200, 6000, burung);
        if (!malam) berkala(6000, 14000, () => {             // anak jauh: seruan samar
          const dasar = 700 + acak() * 500;
          for (let i = 0; i < 3 + Math.floor(acak() * 3); i++)
            nada({ freq: dasar * (1 + acak() * 0.35),
              freqAkhir: dasar * (0.85 + acak() * 0.3), jenis: 'triangle',
              durasi: 0.16, volume: 0.02, tunda: i * (0.22 + acak() * 0.25),
              tujuan: g, serang: 0.05 });
        });
        berkala(7000, 18000, () =>                           // bola memantul jauh
          nada({ freq: goyang(150, 0.1), freqAkhir: 90, durasi: 0.12,
            volume: 0.06, tujuan: g }));
        if (malam) berkala(600, 1300, jangkrik);
      }
      if (lokasi === 'puskesmas') {
        tambah(lapisanDerau(g, { freq: 340, volume: 0.012, cokelat: 1 })); // ruangan tenang
        tambah(lapisanNada(g, { freq: 100, volume: 0.012, lfoHz: 0.08, lfoDalam: 0.25 })); // AC jauh
        berkala(7000, 16000, () => {                         // langkah koridor menjauh
          const n = 4 + Math.floor(acak() * 3);
          for (let i = 0; i < n; i++)
            derau({ filter: 'bandpass', freq: 1300, q: 1.2, durasi: 0.06,
              volume: 0.05 * (1 - i / (n + 1)), tunda: i * 0.52, tujuan: g });
        });
        berkala(12000, 28000, () =>                          // bunyi alat jauh "tit"
          nada({ freq: 1568, durasi: 0.18, volume: 0.014, tujuan: g, serang: 0.03 }));
        berkala(10000, 24000, () => bunyiLatar('pintu-buka', 0.16)); // pintu samar
      }
      if (lokasi === 'balai-desa') {
        udaraDesa(0.026);
        tambah(lapisanDerau(g, { freq: 460, volume: 0.02, cokelat: 1,
          lfoHz: 0.11, lfoDalam: 0.45 }));                   // aktivitas jauh
        if (!malam && !hujan) berkala(2000, 5600, burung);
        berkala(6000, 15000, () => bunyiLatar('kursi-geser', 0.2)); // bangku digeser
        berkala(8000, 18000, () => {                         // ketukan kayu samar
          for (let i = 0; i < 2; i++)
            nada({ freq: goyang(420, 0.08), jenis: 'triangle', durasi: 0.1,
              volume: 0.04, tunda: i * 0.34, tujuan: g });
        });
        berkala(11000, 24000, kendaraanJauh);
        if (malam) berkala(550, 1200, jangkrik);
      }
      // cuaca menimpa / menambah lapisan lokasi
      const diDalam = ['dalam-rumah', 'warung', 'minimarket', 'puskesmas',
        'bengkel', 'balai-desa', 'mushola'].includes(lokasi);
      if (hujan) {
        tambah(lapisanDerau(g, { filter: 'bandpass', freq: deras ? 2100 : 2600,
          q: 0.35, volume: (deras ? 0.3 : 0.13) * (diDalam ? 0.45 : 1) })); // hujan
        tambah(lapisanDerau(g, { filter: 'highpass', freq: 5600,
          volume: (deras ? 0.07 : 0.03) * (diDalam ? 0.4 : 1) }));
        if (diDalam)                                         // hujan di atap
          tambah(lapisanDerau(g, { filter: 'bandpass', freq: 1500, q: 0.5,
            volume: deras ? 0.09 : 0.04, lfoHz: 0.16, lfoDalam: 0.35 }));
        berkala(deras ? 900 : 2600, deras ? 2400 : 6000,
          () => bunyiLatar('tetes', 0.6));                   // tetes dari atap
      }
      if (cuaca === 'angin' || cuaca === 'badai') {
        tambah(lapisanDerau(g, { filter: 'bandpass', freq: 480, q: 0.7,
          volume: 0.12, cokelat: 1, lfoHz: 0.11, lfoDalam: 0.75 })); // angin
        berkala(5000, 12000, () =>                           // hembusan lewat
          derau({ filter: 'bandpass', freq: 380, freqAkhir: 900, q: 1.1,
            durasi: 2.6, volume: 0.09, tujuan: g, cokelat: 1, serang: 0.9 }));
        if (!diDalam) berkala(3500, 9000, () =>              // daun bergesek
          derau({ filter: 'bandpass', freq: 3200, q: 0.5, durasi: 1.1,
            volume: 0.035, tujuan: g, serang: 0.35 }));
      }
      if (cuaca === 'badai')
        berkala(9000, 24000, () => bunyiLatar('guntur', 0.8)); // guntur sesekali
      return true;
    }

    // --- musik mood prosedural + fade + ducking ---
    const PROGRESI = PROGRESI_MOOD;
    let musikAktif = null;      // {jenis, gain, timer, langkah}
    let duckManual = false, duckDialog = false;
    function terapkanDucking() {
      if (!ctx || !musikAktif || !musikAktif.gain) return;
      const target = (duckManual || duckDialog) ? 0.22 : 1;
      const t = ctx.currentTime;
      musikAktif.gain.gain.cancelScheduledValues(t);
      musikAktif.gain.gain.setTargetAtTime(target, t, 0.18);
    }
    function hentikanMusik(fadeMs) {
      if (!musikAktif) return;
      const lama = musikAktif;
      musikAktif = null;
      if (lama.timer) clearInterval(lama.timer);
      if (ctx && lama.gain) {
        const t = ctx.currentTime;
        lama.gain.gain.cancelScheduledValues(t);
        lama.gain.gain.setValueAtTime(lama.gain.gain.value, t);
        lama.gain.gain.linearRampToValueAtTime(0.0001, t + fadeMs / 1000);
      }
    }
    function musik(jenis, vol) {
      if (vol != null) aturVolume('musik', vol);
      if (!jenis || jenis === 'tanpa-musik' || jenis === 'hening' ||
          jenis === 'mati') { hentikanMusik(700); return false; }
      const nama = MOOD.includes(jenis) ? jenis : 'hangat';
      if (musikAktif && musikAktif.jenis === nama) return true;
      hentikanMusik(700);
      const def = PROGRESI[nama];
      const keadaan = { jenis: nama, gain: null, timer: null, langkah: 0 };
      musikAktif = keadaan;
      if (!ctx) return true;
      const g = ctx.createGain();
      g.gain.value = 0.0001;
      g.connect(bus.musik);
      g.gain.linearRampToValueAtTime((duckManual || duckDialog) ? 0.22 : 1,
        ctx.currentTime + 1.4);                              // fade-in
      keadaan.gain = g;
      const semi = n => def.akar * Math.pow(2, n / 12);
      const ketukanMs = 60000 / def.tempo / 2;               // langkah = 1/8
      const mainkanLangkah = () => {
        if (musikAktif !== keadaan) return;
        const i = keadaan.langkah++;
        const bar = Math.floor(i / 8) % def.akor.length;
        const barTotal = Math.floor(i / 8);
        // variasi pola berganti tiap 4 bar (satu putaran progresi)
        keadaan.variasi = Math.floor(barTotal / def.akor.length) % def.pola.length;
        const melodi = def.pola[keadaan.variasi];
        if (i % 8 === 0) {                                   // akor + bass tiap bar
          def.akor[bar].forEach(n =>
            nada({ freq: semi(n), jenis: 'sine',
              durasi: ketukanMs * (def.padPanjang ? 11 : 8) / 1000,
              volume: def.padPanjang ? 0.045 : 0.055, tujuan: g, serang: 0.25 }));
          nada({ freq: semi(def.akor[bar][0] - 12),
            jenis: 'triangle', durasi: ketukanMs * 4 / 1000,
            volume: 0.09, tujuan: g, serang: 0.02 });
        }
        if (i % 8 === 4 && def.bass[bar % def.bass.length])  // bass kedua (jalan)
          nada({ freq: semi(def.akor[bar][0] - 12 + def.bass[bar % def.bass.length]),
            jenis: 'triangle', durasi: ketukanMs * 3.5 / 1000,
            volume: 0.07, tujuan: g, serang: 0.02 });
        if (def.denyut && i % 2 === 0)                       // denyut tegang
          nada({ freq: semi(def.akor[bar][0] - 12), jenis: 'sine',
            durasi: ketukanMs / 1000 * 0.9, volume: 0.075, tujuan: g, serang: 0.008 });
        if (def.arpeggio && i % 2 === 0 && acak() < def.arpeggio) {
          const n = def.akor[bar][(i / 2) % def.akor[bar].length] + 12;
          nada({ freq: semi(n), jenis: 'sine', durasi: ketukanMs / 1000 * 2.2,
            volume: 0.032, tujuan: g, serang: 0.02 });
        }
        if (acak() < def.rapat) {                            // melodi pola variasi
          const n = melodi[i % melodi.length];
          nada({ freq: semi(n), jenis: def.jenis,
            durasi: ketukanMs / 1000 * (def.lonceng ? 3.2 : 1.7),
            volume: nama === 'lucu' ? 0.045 : def.lonceng ? 0.055 : 0.075,
            tujuan: g, serang: def.lonceng ? 0.004 : 0.015 });
          if (def.harmoni && acak() < def.harmoni)           // harmoni kelima samar
            nada({ freq: semi(n + 7), jenis: 'sine',
              durasi: ketukanMs / 1000 * 1.4, volume: 0.028, tujuan: g, serang: 0.02 });
          if (def.lonceng)                                   // kilau lonceng malam
            nada({ freq: semi(n + 12), jenis: 'sine',
              durasi: ketukanMs / 1000 * 2.4, volume: 0.016, tujuan: g, serang: 0.003 });
        }
      };
      mainkanLangkah();
      keadaan.timer = setInterval(mainkanLangkah, ketukanMs);
      if (keadaan.timer.unref) keadaan.timer.unref();
      return true;
    }
    function ducking(aktif) {
      duckManual = !!aktif;
      terapkanDucking();
      return duckManual || duckDialog;
    }

    // --- dialog opsional dari URL + lip-sync analyser ---
    const cacheDialog = new Map();   // url -> AudioBuffer
    let dialogSumber = null;         // BufferSource yang sedang berbunyi
    // Putar AudioBuffer dialog (mis. hasil ElevenLabs) dengan spatial
    // posisi pemeran, ducking musik, dan analyser lip-sync. opsi.offset
    // = mulai dari tengah buffer (seek/resume di tengah baris).
    function dialogBuffer(buffer, pos, opsiDialog) {
      opsiDialog = opsiDialog || {};
      if (!buffer || !ctx) return false;
      if (!bolehJadwal('dialog', opsiDialog.sumber || 'dialog',
          buffer.duration * 1000, 2)) return false;
      if (dialogSumber) { try { dialogSumber.stop(); } catch (e) {} }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const g = ctx.createGain();
      g.gain.value = opsiDialog.volume == null ? 1 : jepit(opsiDialog.volume, 0, 1.5);
      src.connect(g);
      g.connect(simpulPosisi(pos, bus.dialog));
      dialogSumber = src;
      duckDialog = true; terapkanDucking();
      src.onended = () => {
        if (dialogSumber === src) dialogSumber = null;
        duckDialog = false; terapkanDucking();
        if (opsiDialog.onended) opsiDialog.onended();
      };
      catatHenti(() => { try { src.stop(); } catch (e) {} });
      src.start(0, jepit(opsiDialog.offset || 0, 0, Math.max(0, buffer.duration - 0.05)));
      return true;
    }
    function dialog(url, pos, opsiDialog) {
      opsiDialog = opsiDialog || {};
      if (!url || !ctx || typeof fetch === 'undefined')
        return Promise.resolve(false);          // tanpa file: diam, bukan error
      const putar = buffer => dialogBuffer(buffer, pos,
        { ...opsiDialog, sumber: opsiDialog.sumber || url });
      if (cacheDialog.has(url)) return Promise.resolve(putar(cacheDialog.get(url)));
      return fetch(url)
        .then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.arrayBuffer(); })
        .then(ab => ctx.decodeAudioData(ab))
        .then(buffer => { cacheDialog.set(url, buffer); return putar(buffer); })
        .catch(() => false);                    // gagal muat = diam tanpa error
    }
    function levelDialog() {
      if (!bus || !bus.analyser || !dialogSumber) return 0;
      const data = new Uint8Array(bus.analyser.fftSize);
      bus.analyser.getByteTimeDomainData(data);
      let jumlah = 0;
      for (let i = 0; i < data.length; i++) {
        const s = (data[i] - 128) / 128;
        jumlah += s * s;
      }
      return jepit(Math.sqrt(jumlah / data.length) * 3.2, 0, 1);
    }

    // --- kontrol umum ---
    function aturVolume(a, b) {
      const ubah = (kanal, nilai) => {
        if (!(kanal in volume) || nilai == null) return;
        volume[kanal] = jepit(nilai, 0, 1);
        if (bus && bus[kanal]) {
          const t = ctx.currentTime;
          bus[kanal].gain.cancelScheduledValues(t);
          bus[kanal].gain.setTargetAtTime(volume[kanal], t, 0.05);
        }
      };
      if (typeof a === 'string') ubah(a, b);
      else if (a) for (const k in volume) ubah(k, a[k]);
      return { ...volume };
    }
    function aturPendengar(pos, hadap) {
      const p = normalPos(pos);
      if (p) pendengar = p;
      if (hadap != null) hadapPendengar = hadap;
      if (ctx && ctx.listener) {
        const L = ctx.listener;
        if (L.positionX) {
          L.positionX.value = pendengar.x;
          L.positionY.value = pendengar.y;
          L.positionZ.value = pendengar.z;
          L.forwardX.value = Math.sin(hadapPendengar);
          L.forwardY.value = 0;
          L.forwardZ.value = Math.cos(hadapPendengar);
          L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
        } else if (L.setPosition) {
          L.setPosition(pendengar.x, pendengar.y, pendengar.z);
          if (L.setOrientation) L.setOrientation(
            Math.sin(hadapPendengar), 0, Math.cos(hadapPendengar), 0, 1, 0);
        }
      }
      return { ...pendengar };
    }
    let tujuanTambahan = null;
    // Salurkan master juga ke node lain (MediaStreamDestination render
    // Cepat) supaya musik+ambience+SFX+dialog ikut terekam, bukan cuma
    // terdengar di speaker. null = lepas.
    function aturTujuanTambahan(node) {
      if (!ctx || !bus) return false;
      if (tujuanTambahan) { try { bus.master.disconnect(tujuanTambahan); } catch (e) {} }
      tujuanTambahan = node || null;
      if (tujuanTambahan) bus.master.connect(tujuanTambahan);
      return !!tujuanTambahan;
    }
    function berhentiSemua() {
      hentikanAmbience(250);
      hentikanMusik(250);
      if (dialogSumber) { try { dialogSumber.stop(); } catch (e) {} dialogSumber = null; }
      duckDialog = false;
      aktif.forEach(a => a.henti.forEach(h => { try { h(); } catch (e) {} }));
      aktif = [];
      cooldownSampai.clear();
    }
    function status() {
      bersihkanAktif();
      return {
        adaAudio: !!ctx,
        volume: { ...volume },
        pendengar: { ...pendengar },
        sumberAktif: aktif.length,
        batasSumber,
        dimainkan, ditolakCooldown, ditolakPenuh,
        ambience: ambienceAktif ? { lokasi: ambienceAktif.lokasi,
          waktu: ambienceAktif.waktu, cuaca: ambienceAktif.cuaca } : null,
        musik: musikAktif ? musikAktif.jenis : null,
        musikVariasi: musikAktif ? (musikAktif.variasi || 0) : null,
        ducking: duckManual || duckDialog,
        dialogBerbunyi: !!dialogSumber,
      };
    }
    // Browser sering mulai dalam keadaan suspended sampai ada gestur user.
    function lanjutkan() {
      if (ctx && ctx.state === 'suspended' && ctx.resume)
        return ctx.resume().then(() => true).catch(() => false);
      return Promise.resolve(!!ctx);
    }

    aturPendengar(pendengar, 0);
    return { aturVolume, aturPendengar, langkah, kejadian, ambience, musik,
      ducking, dialog, dialogBuffer, levelDialog, aturTujuanTambahan,
      berhentiSemua, status, lanjutkan };
  }

  const Suara = { buatSuara, PERMUKAAN, KEJADIAN, MOOD, LOKASI, COOLDOWN,
    POLA_MUSIK: Object.fromEntries(Object.entries(PROGRESI_MOOD).map(
      ([k, v]) => [k, { tempo: v.tempo, variasi: v.pola.length }])) };
  if (typeof module !== 'undefined' && module.exports) module.exports = Suara;
  global.Suara = Suara;
})(typeof window !== 'undefined' ? window : globalThis);
