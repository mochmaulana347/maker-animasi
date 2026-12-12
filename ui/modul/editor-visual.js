/*
 * Editor Visual — bikin naskah lewat formulir, tanpa menulis JSON.
 * Dimuat setelah app.js. Panelnya dibuat sendiri lewat DOM dan disisipkan
 * ke panel kiri (sebelum bagian "Naskah"), jadi app.js tidak perlu diubah.
 *
 * Fungsi murni (bisa diuji di Node, tanpa DOM):
 *   EditorVisual.buatNaskah(state)  -> objek naskah format docs/FORMAT-NASKAH.md
 *   EditorVisual.dariNaskah(json)   -> { state, peringatan: [teks, ...] }
 *
 * Bentuk state formulir:
 *   { judul, rasio, panggung, waktu, cuaca, mood, musik, volumeMusik,
 *     pemeran: [{ nama, skin, posisi: 'kiri'|'tengah'|'kanan' }],
 *     adegan: [{ durasi, panggung: ''|nama, waktu: ''|nama, mood: ''|nama,
 *                kameraPreset, kameraGerakan,
 *                peran: [{ aksi, ekspresi }],        // sejajar daftar pemeran
 *                dialog: [{ pemeran: nomorUrut, teks }] }] }
 *   panggung/waktu/mood adegan kosong = sama seperti sebelumnya.
 *   aksi: 'diam' | 'mendengarkan' | 'jalan-kiri' | 'jalan-tengah' |
 *         'jalan-kanan' | 'duduk' | salah satu nama GESTURE di bawah.
 */
(function (global) {
  'use strict';

  // --- daftar pilihan (nilai persis seperti format naskah) ---
  const PANGGUNG = [
    ['jalan-kampung', 'Jalan kampung'], ['pos-ronda', 'Pos ronda'],
    ['warung-kopi', 'Warung kopi'], ['dalam-rumah', 'Dalam rumah'],
    ['mushola', 'Mushola'], ['bengkel', 'Bengkel'],
    ['minimarket', 'Minimarket'], ['lapangan', 'Lapangan'],
    ['puskesmas', 'Puskesmas'], ['balai-desa', 'Balai desa'],
  ];
  const SKIN = [
    ['pak-rt', 'Pak RT'], ['bapak-ronda', 'Bapak ronda'],
    ['ibu-warung-hijab', 'Ibu warung (hijab)'], ['ibu-kerudung', 'Ibu kerudung'],
    ['mas-ojol', 'Mas ojol'], ['satpam', 'Satpam'],
    ['kakek-sarung', 'Kakek bersarung'], ['anak-sd', 'Anak SD'],
    ['anak-smp', 'Anak SMP'], ['bapak-warung', 'Bapak warung kopi'],
    ['petani-lokal', 'Petani'], ['mbak-kasir', 'Mbak kasir'],
  ];
  const RASIO = [['9:16', '9:16 tegak (TikTok/Reels)'],
    ['16:9', '16:9 mendatar (YouTube)'], ['1:1', '1:1 persegi']];
  const WAKTU = [['siang', 'Siang / pagi'], ['sore', 'Sore'], ['malam', 'Malam']];
  const CUACA = [['cerah', 'Cerah'], ['hujan', 'Hujan'], ['salju', 'Salju']];
  const MOOD = [['otomatis', 'Otomatis'], ['netral', 'Netral'],
    ['hangat', 'Hangat'], ['dingin', 'Dingin'], ['sedih', 'Sedih'],
    ['tegang', 'Tegang'], ['pagi', 'Pagi'], ['malam', 'Malam']];
  const MUSIK = [['ceria', 'Ceria'], ['tenang', 'Tenang'], ['malam', 'Malam'],
    ['sedih', 'Sedih'], ['tanpa', 'Tanpa musik']];
  const POSISI = [['kiri', 'Kiri'], ['tengah', 'Tengah'], ['kanan', 'Kanan']];
  const KAMERA_PRESET = [
    ['lebar', 'Lebar — semua terlihat'], ['mata', 'Setinggi mata'],
    ['dekat', 'Dekat'], ['atas', 'Dari atas'],
    ['medium', 'Medium — setengah badan'], ['two-shot', 'Dua orang'],
    ['close-up', 'Wajah dekat'], ['over-shoulder', 'Lewat bahu lawan'],
    ['shot-reverse', 'Bergantian bicara'], ['wide', 'Sangat lebar'],
    ['static', 'Diam total'], ['auto', 'Otomatis — dipilihkan'],
  ];
  const KAMERA_GERAKAN = [
    ['diam', 'Diam'], ['zoom-in', 'Mendekat pelan'], ['zoom-out', 'Menjauh pelan'],
    ['pan-kiri', 'Geser ke kiri'], ['pan-kanan', 'Geser ke kanan'],
    ['dolly-maju', 'Kamera maju'], ['dolly-mundur', 'Kamera mundur'],
    ['follow', 'Ikuti yang bicara'],
  ];
  const GESTURE = ['angguk', 'geleng-pelan', 'lambai-pelan', 'menunjuk',
    'tepuk-bahu', 'pegang-cangkir', 'berdoa', 'menunggu', 'mendengarkan',
    'berpikir'];
  const AKSI_DASAR = [
    ['diam', 'Diam / bicara'], ['mendengarkan', 'Mendengarkan'],
    ['jalan-kiri', 'Jalan ke kiri'], ['jalan-tengah', 'Jalan ke tengah'],
    ['jalan-kanan', 'Jalan ke kanan'], ['duduk', 'Duduk'],
  ];
  const EKSPRESI = ['netral', 'senang', 'sedih', 'kaget', 'malu', 'lelah',
    'bingung', 'lega', 'terharu'];

  const nilaiDari = (daftar) => daftar.map((d) => d[0]);
  const ada = (daftar, v) => nilaiDari(daftar).includes(v);
  const jepit = (v, a, b) => Math.max(a, Math.min(b, v));

  // id pemeran otomatis dari nama: "Pak RT" -> "pakrt", dobel diberi nomor.
  function buatId(nama, skin, terpakai) {
    let dasar = String(nama || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!dasar) dasar = String(skin || 'pemeran').replace(/[^a-z0-9]/g, '') || 'pemeran';
    let id = dasar, n = 2;
    while (terpakai.has(id)) id = dasar + (n++);
    terpakai.add(id);
    return id;
  }

  // Titik kiri/tengah/kanan. Pemeran yang berbagi titik yang sama digeser
  // sedikit menyamping + maju/mundur supaya badan tidak tumpang tindih.
  function titik(tempat, urut, semuaTempat) {
    const xDasar = { kiri: -3, tengah: 0, kanan: 3 }[tempat] ?? 0;
    const sekelompok = semuaTempat
      .map((t, i) => (t === tempat ? i : -1)).filter((i) => i >= 0);
    const k = sekelompok.indexOf(urut);
    const geser = (k - (sekelompok.length - 1) / 2);
    return [+(xDasar + geser * 1.4).toFixed(2), +(geser * 0.7).toFixed(2)];
  }

  function buatNaskah(state) {
    state = state || {};
    const pemeranIn = (state.pemeran || []).filter(Boolean);
    const adeganIn = (state.adegan || []).filter(Boolean);
    if (!pemeranIn.length) throw new Error('Tambahkan minimal satu pemeran dulu.');
    if (!adeganIn.length) throw new Error('Tambahkan minimal satu adegan dulu.');

    const terpakai = new Set();
    const tempatAwal = pemeranIn.map((p) =>
      ada(POSISI, p.posisi) ? p.posisi : 'tengah');
    const pemeran = pemeranIn.map((p, i) => ({
      id: buatId(p.nama, p.skin, terpakai),
      nama: String(p.nama || '').trim() || 'Pemeran ' + (i + 1),
      skin: p.skin || 'pak-rt',
      posisi: titik(tempatAwal[i], i, tempatAwal),
      hadap: tempatAwal[i] === 'kiri' ? 90 : tempatAwal[i] === 'kanan' ? 270 : 0,
    }));
    const idDari = (urut) => (pemeran[urut] || pemeran[0]).id;

    const adegan = adeganIn.map((a) => {
      const dialog = (a.dialog || [])
        .filter((d) => d && String(d.teks || '').trim())
        .map((d) => ({ pemeran: idDari(+d.pemeran || 0), teks: String(d.teks).trim() }));
      const pembicara = new Set(dialog.map((d) => d.pemeran));

      // tujuan jalan dihitung per kelompok tujuan agar tidak bertabrakan
      const tujuan = pemeran.map((_, i) => {
        const aksi = ((a.peran || [])[i] || {}).aksi || 'diam';
        return aksi.startsWith('jalan-') ? aksi.slice(6) : null;
      });

      const aksi = pemeran.map((p, i) => {
        const peran = (a.peran || [])[i] || {};
        const jenis = peran.aksi || 'diam';
        const hasil = { pemeran: p.id };
        if (tujuan[i]) {
          hasil.animasi = 'jalan';
          hasil.ke = titik(tujuan[i], i, tujuan);
        } else if (jenis === 'duduk') {
          hasil.postur = 'duduk';
          hasil.gesture = null;
        } else if (jenis === 'mendengarkan' || GESTURE.includes(jenis)) {
          hasil.gesture = jenis;
          if (jenis === 'tepuk-bahu' && pemeran.length > 1)
            hasil.target = pemeran.find((q) => q.id !== p.id).id;
        } else { // diam: yang sedang bicara bergerak ngobrol, sisanya idle
          hasil.animasi = pembicara.has(p.id) ? 'ngobrol' : 'idle';
          hasil.postur = 'berdiri';
          hasil.gesture = null;
        }
        if (peran.ekspresi) hasil.ekspresi = peran.ekspresi;
        return hasil;
      });

      // kamera: target = pembicara pertama (atau pemeran pertama),
      // lawan = orang lain pertama. Preset dua orang butuh minimal 2 pemeran.
      let preset = a.kameraPreset || 'mata';
      if (['two-shot', 'over-shoulder', 'shot-reverse'].includes(preset)
          && pemeran.length < 2) preset = 'medium';
      const gerakan = a.kameraGerakan || 'diam';
      const kamera = { preset, gerakan };
      const target = dialog.length ? dialog[0].pemeran : pemeran[0].id;
      const lawan = (dialog.find((d) => d.pemeran !== target) || {}).pemeran
        || (pemeran.find((p) => p.id !== target) || {}).id;
      if (['mata', 'dekat', 'medium', 'close-up', 'two-shot', 'over-shoulder',
           'shot-reverse', 'auto'].includes(preset) || gerakan === 'follow')
        kamera.target = target;
      if (['two-shot', 'over-shoulder', 'shot-reverse'].includes(preset) && lawan)
        kamera.lawan = lawan;

      const hasil = {
        durasi: jepit(+a.durasi || 6, 2, 60),
        kamera, aksi, dialog, narasi: '', subtitle: '',
      };
      if (a.panggung) hasil.panggung = a.panggung;
      if (a.waktu) hasil.waktu = a.waktu;
      if (a.mood && a.mood !== 'otomatis') hasil.mood = a.mood;
      // urutan field enak dibaca: suasana dulu, baru isi adegan
      const { durasi, panggung, waktu, mood, ...isi } = hasil;
      return { durasi, ...(panggung ? { panggung } : {}),
        ...(waktu ? { waktu } : {}), ...(mood ? { mood } : {}), ...isi };
    });

    const naskah = {
      judul: String(state.judul || '').trim() || 'Tanpa Judul',
      rasio: ada(RASIO, state.rasio) ? state.rasio : '9:16',
      resolusi: 720,
      fps: 30,
      panggung: ada(PANGGUNG, state.panggung) ? state.panggung : 'jalan-kampung',
      waktu: ada(WAKTU, state.waktu) ? state.waktu : 'siang',
      cuaca: ada(CUACA, state.cuaca) ? state.cuaca : 'cerah',
      gayaKarakter: 'blok',
      musik: {
        jenis: ada(MUSIK, state.musik) ? state.musik : 'tenang',
        volume: jepit(state.volumeMusik ?? 0.35, 0, 1),
      },
      pemeran, adegan,
    };
    if (state.mood && state.mood !== 'otomatis' && ada(MOOD, state.mood))
      naskah.mood = state.mood;
    return naskah;
  }

  // Kebalikan buatNaskah sebisanya: naskah JSON -> state formulir.
  // Yang tidak bisa diwakili formulir sederhana disederhanakan + dicatat
  // di peringatan, bukan diam-diam hilang.
  function dariNaskah(n) {
    const peringatan = [];
    if (!n || typeof n !== 'object' || !Array.isArray(n.pemeran)
        || !Array.isArray(n.adegan) || !n.pemeran.length || !n.adegan.length)
      throw new Error('Isi editor bukan naskah yang dikenal '
        + '(butuh daftar pemeran dan adegan).');

    const urutDariId = {};
    const pemeran = n.pemeran.map((p, i) => {
      urutDariId[p.id] = i;
      if (p.skin && !ada(SKIN, p.skin))
        peringatan.push('Skin "' + p.skin + '" tidak ada di pilihan editor, '
          + 'tetap dipertahankan apa adanya.');
      const x = Array.isArray(p.posisi) ? +p.posisi[0] || 0 : 0;
      return {
        nama: p.nama || p.id || 'Pemeran ' + (i + 1),
        skin: p.skin || 'pak-rt',
        posisi: x < -1 ? 'kiri' : x > 1 ? 'kanan' : 'tengah',
      };
    });

    const adegan = n.adegan.map((a, ai) => {
      const peran = pemeran.map(() => ({ aksi: 'diam', ekspresi: 'netral' }));
      for (const ak of a.aksi || []) {
        const i = urutDariId[ak.pemeran];
        if (i === undefined) continue;
        const r = peran[i];
        if (ak.ekspresi)
          r.ekspresi = EKSPRESI.includes(ak.ekspresi) ? ak.ekspresi : 'netral';
        const duduk = (ak.postur || '').startsWith('duduk') || ak.animasi === 'duduk';
        if ((ak.animasi === 'jalan' || ak.animasi === 'lari') && Array.isArray(ak.ke)) {
          const x = +ak.ke[0] || 0;
          r.aksi = 'jalan-' + (x < -1 ? 'kiri' : x > 1 ? 'kanan' : 'tengah');
        } else if (duduk) {
          r.aksi = 'duduk';
          if (ak.gesture) peringatan.push('Adegan ' + (ai + 1)
            + ': aksi duduk + gesture disederhanakan jadi duduk saja.');
        } else if (ak.gesture && GESTURE.includes(ak.gesture)) {
          r.aksi = ak.gesture;
        } else if (ak.gesture || (ak.animasi && !['idle', 'ngobrol'].includes(ak.animasi))) {
          peringatan.push('Adegan ' + (ai + 1) + ': aksi "'
            + (ak.gesture || ak.animasi) + '" tidak ada di editor, jadi diam.');
        }
      }
      const dialog = [];
      for (const d of a.dialog || []) {
        if (urutDariId[d.pemeran] === undefined) {
          peringatan.push('Adegan ' + (ai + 1) + ': dialog dari pemeran tak dikenal dilewati.');
          continue;
        }
        dialog.push({ pemeran: urutDariId[d.pemeran], teks: d.teks || '' });
      }
      const preset = (a.kamera || {}).preset || 'mata';
      if (!ada(KAMERA_PRESET, preset))
        peringatan.push('Adegan ' + (ai + 1) + ': kamera "' + preset
          + '" tidak ada di pilihan editor, tetap dipertahankan.');
      return {
        durasi: +a.durasi || 6,
        panggung: a.panggung || '', waktu: a.waktu || '', mood: a.mood || '',
        kameraPreset: preset,
        kameraGerakan: (a.kamera || {}).gerakan || 'diam',
        peran, dialog,
      };
    });

    return {
      peringatan: [...new Set(peringatan)],
      state: {
        judul: n.judul || '', rasio: n.rasio || '9:16',
        panggung: n.panggung || 'jalan-kampung', waktu: n.waktu || 'siang',
        cuaca: n.cuaca || 'cerah', mood: n.mood || 'otomatis',
        musik: (n.musik || {}).jenis || 'tenang',
        volumeMusik: (n.musik || {}).volume ?? 0.35,
        pemeran, adegan,
      },
    };
  }

  function stateAwal() {
    return {
      judul: 'Ronda Malam Ini', rasio: '9:16', panggung: 'pos-ronda',
      waktu: 'malam', cuaca: 'cerah', mood: 'otomatis', musik: 'tenang',
      volumeMusik: 0.35,
      pemeran: [
        { nama: 'Pak RT', skin: 'pak-rt', posisi: 'kiri' },
        { nama: 'Pak Badrun', skin: 'bapak-ronda', posisi: 'kanan' },
      ],
      adegan: [
        { durasi: 6, panggung: '', waktu: '', mood: '',
          kameraPreset: 'lebar', kameraGerakan: 'diam',
          peran: [{ aksi: 'jalan-tengah', ekspresi: 'netral' },
                  { aksi: 'duduk', ekspresi: 'lelah' }],
          dialog: [{ pemeran: 0, teks: 'Pak Badrun, ronda kok tidur?' }] },
        { durasi: 6, panggung: '', waktu: '', mood: '',
          kameraPreset: 'two-shot', kameraGerakan: 'diam',
          peran: [{ aksi: 'mendengarkan', ekspresi: 'senang' },
                  { aksi: 'duduk', ekspresi: 'senang' }],
          dialog: [{ pemeran: 1, teks: 'Ini strategi, Pak. Kuping saya tetap terbuka.' }] },
      ],
    };
  }

  const EditorVisual = { buatNaskah, dariNaskah, stateAwal,
    PANGGUNG, SKIN, KAMERA_PRESET, KAMERA_GERAKAN, GESTURE, EKSPRESI, MOOD };
  global.EditorVisual = EditorVisual;
  if (typeof module !== 'undefined' && module.exports) module.exports = EditorVisual;

  // ================= panel formulir (hanya di browser) =================
  if (typeof document === 'undefined' || !document.getElementById) return;
  const panel = document.getElementById('panel');
  if (!panel) return;

  let state = stateAwal();
  let pesan = '';
  EditorVisual.ambilState = () => JSON.parse(JSON.stringify(state));

  const gaya = document.createElement('style');
  gaya.textContent = [
    '#editorVisual{border:1px solid var(--line);border-radius:10px;',
    'padding:8px 10px;margin:0 0 12px;background:var(--panel2)}',
    '#editorVisual>summary{cursor:pointer;font-weight:700;padding:2px 0}',
    '#editorVisual h3{font-size:12px;letter-spacing:.06em;text-transform:uppercase;',
    'color:var(--mut);margin:14px 0 6px}',
    '#editorVisual .ev-kartu{border:1px solid var(--line);border-radius:8px;',
    'padding:8px;margin-bottom:8px;background:var(--panel)}',
    '#editorVisual .ev-judul{display:flex;align-items:center;gap:4px;margin-bottom:6px}',
    '#editorVisual .ev-judul b{flex:1}',
    '#editorVisual .ev-judul button{min-height:28px;padding:0 8px}',
    '#editorVisual select,#editorVisual input{width:100%}',
    '#editorVisual .baris label{flex:0 0 82px}',
    '#editorVisual .ev-peran{border-top:1px dashed var(--line);padding-top:6px;margin-top:6px}',
    '#editorVisual .ev-tombol{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}',
    '#editorVisual .ev-tombol button{flex:1}',
  ].join('');
  (document.head || panel).appendChild(gaya);

  const kotak = document.createElement('details');
  kotak.id = 'editorVisual';
  const ringkasan = document.createElement('summary');
  ringkasan.textContent = '✏️ Editor visual — bikin naskah tanpa JSON';
  const isi = document.createElement('div');
  kotak.appendChild(ringkasan);
  kotak.appendChild(isi);
  // sisipkan sebelum bagian "Naskah" supaya gampang ditemukan
  const judulNaskah = [...(panel.children || [])]
    .find((el) => el.tagName === 'H2' && el.textContent.trim() === 'Naskah');
  if (judulNaskah) panel.insertBefore(kotak, judulNaskah);
  else panel.appendChild(kotak);

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // <option> dari daftar [nilai,label]; nilai tak dikenal (hasil muat dari
  // editor) tetap ditampilkan supaya tidak hilang diam-diam.
  function opsi(daftar, nilai, labelKosong) {
    let h = labelKosong ? `<option value="">${esc(labelKosong)}</option>` : '';
    if (nilai && !ada(daftar, nilai))
      h += `<option value="${esc(nilai)}" selected>${esc(nilai)} (dari naskah)</option>`;
    for (const [v, label] of daftar)
      h += `<option value="${esc(v)}"${v === nilai ? ' selected' : ''}>${esc(label)}</option>`;
    return h;
  }
  const baris = (label, kontrol) =>
    `<div class="baris"><label>${esc(label)}</label>${kontrol}</div>`;
  const pilihUmum = (bidang, daftar, nilai) =>
    `<select data-umum="${bidang}">${opsi(daftar, nilai)}</select>`;

  function render() {
    let h = '<p class="kecil">Isi formulir ini, lalu klik '
      + '<b>Buat &amp; Terapkan</b>. JSON-nya dibuatkan otomatis.</p>';
    h += '<h3>Cerita</h3>';
    h += baris('Judul', `<input type="text" data-umum="judul" value="${esc(state.judul)}" placeholder="Judul cerita">`);
    h += baris('Rasio', pilihUmum('rasio', RASIO, state.rasio));
    h += baris('Panggung', pilihUmum('panggung', PANGGUNG, state.panggung));
    h += baris('Waktu', pilihUmum('waktu', WAKTU, state.waktu));
    h += baris('Cuaca', pilihUmum('cuaca', CUACA, state.cuaca));
    h += baris('Suasana', pilihUmum('mood', MOOD, state.mood));
    h += baris('Musik', pilihUmum('musik', MUSIK, state.musik));

    h += '<h3>Pemeran</h3>';
    state.pemeran.forEach((p, i) => {
      h += `<div class="ev-kartu"><div class="ev-judul"><b>Pemeran ${i + 1}</b>`
        + `<button data-btn="hapus-pemeran" data-i="${i}"${state.pemeran.length < 2 ? ' disabled' : ''}>Hapus</button></div>`;
      h += baris('Nama', `<input type="text" data-p="${i}" data-f="nama" value="${esc(p.nama)}" placeholder="Nama pemeran">`);
      h += baris('Penampilan', `<select data-p="${i}" data-f="skin">${opsi(SKIN, p.skin)}</select>`);
      h += baris('Posisi awal', `<select data-p="${i}" data-f="posisi">${opsi(POSISI, p.posisi)}</select>`);
      h += '</div>';
    });
    h += '<button data-btn="tambah-pemeran" style="width:100%">+ Tambah pemeran</button>';

    h += '<h3>Adegan</h3>';
    state.adegan.forEach((a, ai) => {
      h += `<div class="ev-kartu"><div class="ev-judul"><b>Adegan ${ai + 1}</b>`
        + `<button data-btn="naik-adegan" data-i="${ai}" title="Naikkan"${ai === 0 ? ' disabled' : ''}>↑</button>`
        + `<button data-btn="turun-adegan" data-i="${ai}" title="Turunkan"${ai === state.adegan.length - 1 ? ' disabled' : ''}>↓</button>`
        + `<button data-btn="hapus-adegan" data-i="${ai}"${state.adegan.length < 2 ? ' disabled' : ''}>Hapus</button></div>`;
      h += baris('Durasi (detik)', `<input type="number" min="2" max="60" step="1" data-a="${ai}" data-f="durasi" value="${esc(a.durasi)}">`);
      h += baris('Panggung', `<select data-a="${ai}" data-f="panggung">${opsi(PANGGUNG, a.panggung, 'Sama seperti sebelumnya')}</select>`);
      h += baris('Waktu', `<select data-a="${ai}" data-f="waktu">${opsi(WAKTU, a.waktu, 'Sama seperti sebelumnya')}</select>`);
      h += baris('Suasana', `<select data-a="${ai}" data-f="mood">${opsi(MOOD.slice(1), a.mood, 'Sama seperti sebelumnya')}</select>`);
      h += baris('Kamera', `<select data-a="${ai}" data-f="kameraPreset">${opsi(KAMERA_PRESET, a.kameraPreset)}</select>`);
      h += baris('Gerakan kamera', `<select data-a="${ai}" data-f="kameraGerakan">${opsi(KAMERA_GERAKAN, a.kameraGerakan)}</select>`);

      state.pemeran.forEach((p, i) => {
        const r = a.peran[i] || { aksi: 'diam', ekspresi: 'netral' };
        const gestureOpsi = GESTURE.filter((g) => g !== 'mendengarkan')
          .map((g) => [g, g.replace(/-/g, ' ')]);
        h += `<div class="ev-peran"><b>${esc(p.nama || 'Pemeran ' + (i + 1))}</b>`;
        h += baris('Aksi', `<select data-a="${ai}" data-p="${i}" data-f="aksi">`
          + `<optgroup label="Dasar">${opsi(AKSI_DASAR, r.aksi)}</optgroup>`
          + `<optgroup label="Gerakan">${opsi(gestureOpsi, r.aksi)}</optgroup></select>`);
        h += baris('Ekspresi', `<select data-a="${ai}" data-p="${i}" data-f="ekspresi">`
          + opsi(EKSPRESI.map((e) => [e, e]), r.ekspresi) + '</select>');
        h += '</div>';
      });

      h += '<div class="ev-peran"><b>Dialog</b></div>';
      a.dialog.forEach((d, di) => {
        const pembicara = state.pemeran.map((p, i) =>
          [String(i), p.nama || 'Pemeran ' + (i + 1)]);
        h += `<div class="baris"><select data-a="${ai}" data-d="${di}" data-f="pemeran" style="flex:0 0 96px">`
          + opsi(pembicara, String(d.pemeran)) + '</select>'
          + `<input type="text" data-a="${ai}" data-d="${di}" data-f="teks" value="${esc(d.teks)}" placeholder="Kata-katanya…">`
          + `<button data-btn="hapus-dialog" data-a="${ai}" data-i="${di}" title="Hapus baris dialog">✕</button></div>`;
      });
      h += `<button data-btn="tambah-dialog" data-a="${ai}" style="width:100%">+ Tambah dialog</button>`;
      h += '</div>';
    });
    h += '<button data-btn="tambah-adegan" style="width:100%">+ Tambah adegan</button>';

    h += '<div class="ev-tombol">'
      + '<button data-btn="terapkan" class="utama">✔ Buat &amp; Terapkan</button></div>'
      + '<div class="ev-tombol">'
      + '<button data-btn="unduh">💾 Unduh JSON</button>'
      + '<button data-btn="muat">↩ Muat dari editor</button></div>'
      + `<p class="kecil" id="evStatus">${esc(pesan)}</p>`;
    isi.innerHTML = h;
  }

  function setPesan(teks) {
    pesan = teks;
    const el = document.getElementById('evStatus');
    if (el) el.textContent = teks;
  }

  function naskahDariFormulir() { return buatNaskah(state); }

  const aksiTombol = {
    'tambah-pemeran': () => {
      state.pemeran.push({ nama: 'Pemeran ' + (state.pemeran.length + 1),
        skin: 'ibu-kerudung', posisi: 'tengah' });
      state.adegan.forEach((a) => a.peran.push({ aksi: 'diam', ekspresi: 'netral' }));
      render();
    },
    'hapus-pemeran': (i) => {
      state.pemeran.splice(i, 1);
      state.adegan.forEach((a) => {
        a.peran.splice(i, 1);
        a.dialog = a.dialog.filter((d) => d.pemeran !== i)
          .map((d) => ({ ...d, pemeran: d.pemeran > i ? d.pemeran - 1 : d.pemeran }));
      });
      render();
    },
    'tambah-adegan': () => {
      const akhir = state.adegan[state.adegan.length - 1];
      state.adegan.push({
        durasi: 6, panggung: '', waktu: '', mood: '',
        kameraPreset: akhir ? akhir.kameraPreset : 'mata',
        kameraGerakan: 'diam',
        peran: state.pemeran.map(() => ({ aksi: 'diam', ekspresi: 'netral' })),
        dialog: [{ pemeran: 0, teks: '' }],
      });
      render();
    },
    'hapus-adegan': (i) => { state.adegan.splice(i, 1); render(); },
    'naik-adegan': (i) => {
      [state.adegan[i - 1], state.adegan[i]] = [state.adegan[i], state.adegan[i - 1]];
      render();
    },
    'turun-adegan': (i) => {
      [state.adegan[i + 1], state.adegan[i]] = [state.adegan[i], state.adegan[i + 1]];
      render();
    },
    'tambah-dialog': (_i, el) => {
      state.adegan[+el.dataset.a].dialog.push({ pemeran: 0, teks: '' });
      render();
    },
    'hapus-dialog': (i, el) => {
      state.adegan[+el.dataset.a].dialog.splice(i, 1);
      render();
    },
    'terapkan': () => {
      try {
        const naskah = naskahDariFormulir();
        const editor = document.getElementById('editor');
        const btn = document.getElementById('btnTerapkan');
        if (!editor || !btn) {
          setPesan('Kotak editor / tombol Terapkan tidak ditemukan di halaman ini.');
          return;
        }
        editor.value = JSON.stringify(naskah, null, 2);
        const judul = document.getElementById('judul');
        if (judul) judul.value = naskah.judul;
        btn.click();
        setPesan('Naskah "' + naskah.judul + '" dibuat dan diterapkan ('
          + naskah.adegan.length + ' adegan). Tekan ▶ Putar untuk melihatnya.');
      } catch (e) { setPesan('Belum bisa dibuat: ' + e.message); }
    },
    'unduh': () => {
      try {
        const naskah = naskahDariFormulir();
        const nama = (naskah.judul.toLowerCase().replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'naskah') + '.json';
        const url = URL.createObjectURL(new Blob(
          [JSON.stringify(naskah, null, 2)], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url; a.download = nama; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        setPesan('File ' + nama + ' diunduh.');
      } catch (e) { setPesan('Belum bisa diunduh: ' + e.message); }
    },
    'muat': () => {
      const editor = document.getElementById('editor');
      if (!editor || !editor.value.trim()) {
        setPesan('Kotak editor masih kosong, tidak ada yang bisa dimuat.');
        return;
      }
      let json;
      try { json = JSON.parse(editor.value); }
      catch (e) {
        setPesan('JSON di kotak editor tidak bisa dibaca (' + e.message
          + '). Perbaiki dulu, atau buat baru lewat formulir ini.');
        return;
      }
      try {
        const hasil = dariNaskah(json);
        state = hasil.state;
        pesan = 'Naskah "' + (state.judul || 'Tanpa Judul')
          + '" dimuat ke formulir.'
          + (hasil.peringatan.length
            ? ' Catatan: ' + hasil.peringatan.join(' ') : '');
        render();
      } catch (e) { setPesan('Tidak bisa dimuat: ' + e.message); }
    },
  };

  kotak.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('[data-btn]');
    if (!el || el.disabled) return;
    const fn = aksiTombol[el.dataset.btn];
    if (fn) fn(+el.dataset.i || 0, el);
  });

  function ubahState(el) {
    const d = el.dataset;
    if (d.umum) { state[d.umum] = el.value; return; }
    if (d.d !== undefined) {
      const dialog = state.adegan[+d.a].dialog[+d.d];
      dialog[d.f] = d.f === 'pemeran' ? +el.value : el.value;
    } else if (d.a !== undefined && d.p !== undefined) {
      state.adegan[+d.a].peran[+d.p][d.f] = el.value;
    } else if (d.a !== undefined) {
      state.adegan[+d.a][d.f] = d.f === 'durasi' ? +el.value : el.value;
    } else if (d.p !== undefined) {
      state.pemeran[+d.p][d.f] = el.value;
    }
  }
  // ketikan langsung disimpan tanpa render ulang (fokus tidak hilang);
  // ganti nama pemeran perlu render agar label dialog ikut berubah.
  kotak.addEventListener('input', (e) => {
    if (e.target.dataset && (e.target.dataset.umum || e.target.dataset.f))
      ubahState(e.target);
  });
  kotak.addEventListener('change', (e) => {
    if (!e.target.dataset || !(e.target.dataset.umum || e.target.dataset.f)) return;
    ubahState(e.target);
    if (e.target.dataset.f === 'nama') render();
  });

  render();
})(typeof window !== 'undefined' ? window : globalThis);
