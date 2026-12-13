# 🎬 Maker Animasi Kampung

Aplikasi desktop ringan (Tauri + Rust) untuk membuat video animasi 3D kampung Indonesia:
naskah ditulis sebagai file JSON (oleh Muse, AI lain, atau kamu sendiri), maker yang
mengeksekusi dan me-render MP4 di laptopmu memakai GPU sendiri.

Isi: 5 panggung (jalan kampung + gang, pos ronda, warung kopi, dalam rumah, mushola),
karakter blok bersendi lengkap dengan 26 skin warga lokal (Pak RT, bapak ronda, ibu daster,
mas ojol, satpam, anak SD, dll), stickman, siang/sore/malam, hujan/salju, musik prosedural
(termasuk musik sedih), narasi suara perangkat, subtitle otomatis, suara dialog ElevenLabs per pemeran.

**Baru di v1.7.0 — physics, collision & smart pathfinding:** capsule collider, registrasi collider lingkungan (dekorasi `solid:false`), A* memutar tembok/lewat pintu, tujuan tak terjangkau berhenti sebagai `unreachable`, debug jalur di panel Fisik & QC, gesture tangan terangkat dikecilkan drastis. Contoh `contoh/09-uji-pathfinding.json`, uji `node scripts/uji-pathfinding.js`.

**v1.6.0 — physical realism + validator:** gait berbasis jarak
tempuh dengan foot locking (kaki stance tidak meluncur), IK dua sendi
kaki/tangan, collision swept anti-tembus dinding + pisah antarkarakter,
state machine gerakan dengan blending, interaksi lingkungan dari naskah
(`interaksi` duduk/meja/pintu/ambil/dorong, `fisik.permukaan` tangga/
rampa/platform, `fisik.penghalang`), panel Fisik & QC (putar
0.25–2x, visualisasi collider/kontak kaki/pusat gravitasi/jejak root,
validator timeline + auto-fix aman), schema `versiApi` 2 (naskah lama
tetap sah). Roadmap: `ROADMAP.md`. Uji: `node scripts/uji-fisik.js`.

**v1.5.0 — cinematic tahap 2:** depth of field berdasarkan
kedalaman sungguhan (foreground/background blur, fokus ke focus target,
rack focus dari naskah), volumetric light shaft + debu di cahaya, handheld
sangat halus, color grading warm highlights/cool shadows per mood adegan,
preset low-angle/high-angle/wide/static, camera director (`kamera.shots`
+ daftar shot di panel), motion curve editor (kurva akselerasi-deselerasi
bisa diseret), look-at system (mata duluan, kepala menyusul; pendengar
menatap pembicara), scene atmosphere (kabut/haze/angin), preset gaya
cinematic (Film drama/Pagi hangat/Malam sedih/Tegang/Bersih), dan Human
Imperfection (kemiringan bawaan per karakter, langkah kiri-kanan tidak
identik, berat badan tidak teratur). Semua efek bisa dimatikan dari panel.

**Baru di v1.4.0 — akting & kamera film natural:** gesture otomatis tidak
lagi mengangkat tangan ke wajah/dada (sedih = menunduk diam, kaget = mata
lebar, bicara = tangan kebanyakan diam), tempo normal proporsional,
anti-teleport (masuk/keluar frame dengan berjalan, pindah seketika hanya
saat cut ganti lokasi), preset kamera film (establishing, medium, two-shot,
close-up, over-shoulder, shot-reverse-shot dengan aturan 180 derajat, rule
of thirds, shot diam sebagai bawaan), skin baru `ibu-warung-hijab`
(Bu Sari berhijab + celemek).

**Baru di v1.3.1 — naskah panjang multi-lokasi:** satu naskah kini bisa pindah
panggung, waktu, cuaca, dan musik antar adegan (field `panggung`/`waktu`/`cuaca`/
`musik`/`figuran` per adegan, berlanjut sampai diganti), pemeran bisa diatur
kehadirannya per adegan (`tampil`) dan pindah posisi seketika (`posisi` di aksi).
Contohnya naskah panjang **"Warung Bu Sari Hampir Tutup"** (4 menit, 31 adegan,
8 pemeran, 5 lokasi) di menu Contoh naskah.

**v1.3.0 — wajah piksel kotak lembar referensi:** 50 ekspresi bernama
(Netral, Senang, Menyeringai, Datar, Mager, Pusing mata spiral, Sinis, Skeptis,
Canggung, Sungkan, Dingin, Teriak, Muntah, Meringis, Nangis Histeris, Shock mata
putih, Pingsan wajah pucat, Mati mata X, dll) + ekspresi klasik lama, mata persegi
putih dengan pupil kotak dan pantulan kecil, alis piksel tebal, mulut piksel yang
tetap lip-sync mengikuti bunyi dialog, rona pipi garis pink, air mata blok, dan
aksen simbol di atas kepala (Zzz, ?, !, urat marah, bintang, gemetar, keringat,
air mata, rasa malu, panik, petir) otomatis dari ekspresi atau lewat field
`aksen` di naskah. Semua digambar langsung ke tekstur skin sehingga warna dan
pencahayaan menyatu, dan bisa dipratinjau per kelompok di katalog panel.

**v1.1.0 — gesture, postur, ekspresi:** karakter tidak lagi cuma berdiri.
Naskah bisa memanggil postur (duduk, duduk-lantai, bersandar, membungkuk, berlutut,
tiduran, sedih, duduk-sedih), gesture tangan (usap-air-mata, tutup-wajah, pegang-dada,
tepuk-bahu, menengadah, berdoa, pegang-cangkir, tangan-belakang, dll), dan ekspresi
wajah (senyum, sedih, menangis, kaget, lelah). Beberapa aksi berurutan dalam satu
adegan pakai `mulai`/`durasi`; postur & ekspresi berlanjut antar adegan. Contohnya
naskah sedih **"Kursi Kosong di Pos Ronda"** (56 detik) di menu Contoh naskah.

**Baru di v1.9.0 — suara dialog ElevenLabs:** panel khusus kunci API
(tersimpan lokal di laptopmu saja, masked, tidak masuk naskah/repo),
tes koneksi + sisa kuota, daftar suara akunmu, pemetaan suara per
pemeran (otomatis masuk akal: laki-laki muda/ibu/kakek/anak, bisa
diganti + slider stabilitas/emosi), perkiraan karakter kuota sebelum
generate, cache lokal per teks+suara (tidak generate ulang), durasi
dialog/adegan sinkron audio asli, lip-sync mengikuti level suara,
musik ducking, spatial dari posisi pemeran. Render Cepat & Kualitas
mencampur dialog+musik+ambience+SFX ke MP4. Tanpa kunci/gagal API:
subtitle saja, pesan jelas, Play tidak membeku. Cara isi kunci:
panel *Suara dialog ElevenLabs* → tempel kunci `sk_…` → Tes koneksi →
Generate dialog. Uji mock tanpa kunci asli:
`node scripts/uji-elevenlabs.js`.

## Install (Windows)

1. Unduh installer `.msi` atau `.exe` dari halaman **Releases/Actions** repo ini.
2. Jalankan. Kalau Windows SmartScreen protes ("Windows protected your PC"):
   klik **More info** → **Run anyway**. Itu wajar karena aplikasi ini tidak ditandatangani
   sertifikat berbayar; kodenya terbuka di repo ini.
3. **Mode Render Kualitas** (MP4 frame demi frame) langsung bisa dipakai:
   ffmpeg minimal sudah ikut terpasang bersama Maker (auto-install lewat
   installer, tanpa winget dan tanpa unduhan terpisah). Kalau di komputermu
   sudah ada ffmpeg sistem, Maker tetap memakai yang bawaan dulu.

## Cara pakai

1. Buka Maker — contoh naskah "Ronda Mata Tertutup" langsung termuat.
2. Tekan **▶ Putar** untuk pratinjau. Geser garis waktu untuk loncat adegan.
3. Ganti contoh dari menu **Contoh naskah**, atau **Buka naskah…** file `.json` punyamu.
4. Atur rasio, resolusi, panggung, waktu, cuaca, karakter, musik dari panel kiri —
   semua tanpa kode. Editor JSON di panel bisa diedit langsung lalu **Terapkan naskah**.
5. Tekan **🎥 Render MP4**. Hasil masuk folder `Video/MakerAnimasi` (bisa diganti di panel).
   Ada progress bar dan tombol Batal.

## Menulis naskah (termasuk pakai AI lain)

Format lengkap: [docs/FORMAT-NASKAH.md](docs/FORMAT-NASKAH.md) — di dalamnya ada prompt
siap salin untuk AI mana pun. Contoh jadi di folder [contoh/](contoh/).
Naskah adalah file teks terbuka; tidak ada kunci khusus, AI apa pun bisa menulisnya
selama formatnya diikuti.

## Mode render

| Mode | Cara kerja | Hasil |
|---|---|---|
| Kualitas | Render tiap frame deterministik → ffmpeg bawaan (H.264 Media Foundation) + audio AAC | MP4 paling mulus, tanpa install apa pun |
| Cepat | Rekam canvas langsung (MediaRecorder) | MP4/WebM, tanpa ffmpeg, bisa patah kalau laptop sibuk |

Catatan jujur: suara dialog ElevenLabs yang sudah digenerate ikut
terekam ke MP4 (Cepat & Kualitas) tercampur musik/ambience/SFX.
Baris yang belum digenerate tetap subtitle saja. Kualitas suara
tergantung akun/model/suara ElevenLabs pilihanmu dan belum teruji
dengan kunci asli dari sisi pengembang — yang teruji mock API +
cache + sinkron + campuran render.

## Bangun sendiri

Butuh Rust + Tauri v2. `cargo tauri build` di folder ini (frontend di `ui/`, murni
HTML/JS + Three.js, tanpa langkah build npm). CI Windows ada di
`.github/workflows/build-windows.yml`.

Aset model CC0 (Kenney/KayKit), skin orisinal bebas pakai. Bukan produk Mojang/Microsoft.


## v2.4.1 — Samping/belakang asli 6 warga + kepala tidak copot

Dua sheet samping+belakang baru (`docs/aset/warga-samping-belakang-1/2.png`)
dipotong jadi `samping-*.png`/`belakang-*.png` per bagian rig untuk
`pak-rt-2d`, `ibu-kampung-2d`, `kakek-kampung-2d`, `bapak-ronda-2d`,
`ojol-2d`, `anak-kampung-2d` (profil di sheet menghadap kiri, disimpan
ter-flip seperti pemuda; ransel anak, ekor kerudung ibu, sarung kakek,
sepatu bot ronda, jaket ojol ikut tampak samping/belakang asli, bukan
ilusi kompres/flip potongan depan). Kepala seperti copot diperbaiki di
semua karakter aset (termasuk pemuda): potongan kepala memanjang jadi
stub leher/kerah taper yang overlap badan, sisa dagu/kumis statis di
crop torso dibuang, kepala ekspresi warga yang terpotong di dagu diberi
stub dari potongan depannya; overlap bahu/siku/pinggul/lutut/pergelangan
diperbesar, saluran lengan di torso/kaki ditambal warna tepi (ayunan
lengan jalan tidak membuka lubang latar), titik bahu crop dipindah ke
sendi bahu di dalam lengan dan pivot segmen ke pusat isi potongan
(lengan terangkat gesture menempel bahu). Uji: `node scripts/uji-aset2d.js`
(92 lulus, termasuk varian samping/belakang + stub leher semua preset),
screenshot headless depan/samping/belakang/jalan/gesture/close-up kepala
Pak RT menengok-angguk-miring, Play semua contoh tanpa exception.
Batas jujur: lengan samping mengikuti panjang rig depan (di sheet lengan
profil lebih panjang, tangan berhenti setinggi hem), lengan jauh samping
memakai potongan yang sama, mata menyatu di potongan kepala (tidak
berkedip), tambal saluran lengan berupa smear warna tepi kain.

## v2.4.0 — Karakter aset potongan gambar user (warga kampung 2D)

Sheet karakter gambar user dipotong apa adanya (bukan digambar ulang)
jadi PNG transparan per bagian rig di `ui/assets/characters/<id>/parts/`
oleh `scripts/potong-aset2d.py` (matte flood-fill dari tepi, crop segmen
lengan/kaki dengan pivot sendi, teks label dibuang). Preset baru gaya
`"2d"`: `pemuda-kuning` (turnaround asli depan/samping/belakang +
kepala ekspresi senang/sedih/kaget/marah), `pak-rt-2d` (senang),
`ibu-kampung-2d` (kaget), `kakek-kampung-2d` (sedih), `bapak-ronda-2d`,
`ojol-2d` (marah), `anak-kampung-2d`. Engine mendukung `asetGambar`
per bagian (path PNG/dataURL + ukuran/pivot/anchor + varian
samping/belakang) dan `asetGambarEkspresi` (kepala ekspresi potongan
mengikuti ekspresi naskah; lip-sync overlay mulut kecil saat bicara).
Properti potongan sebagai `properti` naskah: kentongan, senter, sapu,
ember, teko, cangkir, tas-pasar, payung (tangan); helm, helm-hijau,
topi, topi-ronda, peci (kepala); jas-hujan (torso), sarung (pinggul),
tas (punggung). Skin lama (`pak-rt`, `mas-ojol`, dst) otomatis memetakan
ke preset aset ini pada gaya 2d. Contoh: menu contoh "Warga Kampung
Aset 2D" (`contoh/13-warga-aset-2d.json`). Uji:
`node scripts/uji-aset2d.js`. Batas jujur: mata menyatu di potongan
kepala (tidak berkedip), lengan/kaki potongan A-pose dirapikan jadi
segmen tegak. (Samping/belakang 6 warga menyusul di v2.4.1.)

## v2.3.0 — Karakter 2D modular hybrid + Character Creator

Gaya karakter baru **Kartun 2D modular**: karakter SVG per bagian tubuh
(kepala, rambut, mata, alis, mulut, torso, lengan, tangan, kaki, aksesori)
dengan rig hierarkis + IK, ekspresi 13 + lip-sync 8 bentuk mulut, animasi
prosedural natural (foot planting anti sliding, weight shift, anticipation,
follow-through, secondary motion), directional depan/samping/belakang atau
billboard di panggung 3D yang sama, bayangan nyata. Preset `anak_sekolah`
dan `ojol`; struktur aset contoh di `ui/assets/characters/`. Panel Character
Creator: edit proporsi/warna/model/outline, preview 3 arah, library lokal,
impor aset SVG/character.json milikmu, ekspor, pakai di naskah. Naskah:
`"gayaKarakter":"2d"`, pemeran `"karakter2d":"ojol"` atau `karakter2dData`
penuh. Contoh: menu contoh "Ojol dan Anak Sekolah (Karakter 2D)".
Blok/stickman dan naskah lama tidak berubah.

## v2.2.1 — Perbaikan Play berhenti (setKamera is not defined)

- Akar: smart-camera membaca variabel `setKamera` yang tidak pernah
  didefinisikan, jadi Play berhenti di adegan berkamera.target.
  Kini membaca pengaturan terpusat (`autoKamera`, `prioritasWajah`,
  `hindariPenghalang`) yang dibuat sebelum runtime kamera.
- Regresi `scripts/uji-play.mjs` memutar semua `contoh/*.json`
  (termasuk demo v22 `contoh/11-demo-v22.json`) dari adegan
  ber-target pertama: waktu harus maju, tanpa exception.

## v2.2.0 — Render lebih cepat, 5 panggung baru, editor visual, suara lebih kaya

- **Render Kualitas lebih cepat**: encode JPEG async (`toBlob`+FileReader)
  dengan pipeline maks 3 frame dalam penerbangan; terukur encode 13,6 →
  4,0 ms/frame (−71%) dan total jalur 114,1 → 93,8 ms/frame (−18%,
  headless SwiftShader). Preset render **Seimbang** (bawaan, persis lama) /
  **Cepat** (JPEG 0,85, bayangan tiap 2 frame, tanpa grain/motion blur) /
  **Tajam** (JPEG 0,96).
- **5 panggung baru**: `bengkel`, `minimarket`, `lapangan`, `puskesmas`,
  `balai-desa` — collider terukur, kamera 4 titik, siang/sore/malam,
  figuran lokal; masuk pilihan panggung, validator, dan dokumentasi.
- **Editor naskah visual**: panel "✏️ Editor visual" menyusun judul,
  pemeran, adegan, kamera, aksi, ekspresi, dan dialog dari form, lalu
  menghasilkan JSON valid dan menerapkannya — tanpa menulis JSON manual.
  Bisa unduh JSON dan memuat naskah yang sedang dibuka ke form.
- **Musik/ambience lebih kaya**: tiap mood 3 variasi melodi berganti tiap
  4 bar; ambience khusus bengkel/minimarket/lapangan/puskesmas/balai-desa;
  hujan ringan/deras dan angin berlapis; crossfade halus anti-restart.

## v2.1.0 — ffmpeg bawaan (tanpa winget)

- Installer kini membawa **ffmpeg minimal** (build sendiri di CI dari sumber
  resmi FFmpeg, lisensi **LGPL-2.1+**, tanpa komponen GPL/nonfree; encoder
  H.264 memakai Media Foundation bawaan Windows). Render **Mode Kualitas**
  langsung jalan setelah install Maker — tidak perlu `winget install
  Gyan.FFmpeg` atau unduhan lain. Lisensi + notice ikut di folder aplikasi
  (`ffmpeg/LICENSE-ffmpeg.md`, `ffmpeg/NOTICE-ffmpeg.txt`); resep build-nya
  terbuka di `scripts/build-ffmpeg-minimal.sh`.
- Urutan pencarian ffmpeg: bawaan Maker → di sebelah executable → PATH
  sistem (libx264 CRF18 bila ada). CI menguji render MP4 ber-audio memakai
  ffmpeg bawaan sebelum installer dibangun (`scripts/uji-render-ffmpeg.py`).

## v2.0.1 — Pengaturan Sederhana/Lanjutan, Reset, Motion & Collision Recovery

- **Mode Sederhana (bawaan)**: Kualitas Animasi (Preview/Standard/Cinematic),
  Kualitas Visual (Rendah/Sedang/Tinggi), Kamera (Auto Camera, Prioritas
  wajah, Hindari penghalang), Suara (keseluruhan/musik/efek/lingkungan),
  Performa (Prioritas FPS/Seimbang/Prioritas Kualitas). Tiap opsi ada
  penjelasan Bahasa Indonesia dan langsung diterapkan ke pratinjau.
- **Mode Lanjutan**: semua pengaturan teknis berkelompok, tiap baris ada
  penjelasan, nilai bawaan, dampak, dan penanda Bawaan/Kustom. Debug
  visual ada di Fisik, QC & Developer Tools.
- **Pencarian pengaturan**: ketik kamera/tangan/gerakan/suara/hujan/
  kualitas/FPS untuk lompat ke pengaturannya.
- **Reset Semua Pengaturan** (dengan konfirmasi) dan reset per kategori
  (Kamera/Animasi/Audio/Visual/Performa/Fisika). Reset TIDAK menghapus
  naskah, scene, karakter/skin, background, audio/cache suara, aset
  impor, proyek tersimpan, maupun kunci ElevenLabs.
- Satu sumber default resmi (`ui/modul/pengaturan.js`, versi pengaturan 2,
  migrasi konfigurasi lama aman) dipakai UI dan runtime yang sama.
- **Collision recovery**: wall sliding (diagonal ke meja tetap meluncur
  samping), deteksi STUCK, hitung ulang jalur otomatis, replanning saat
  objek berpindah, anti-tunneling kecepatan tinggi, status
  STUCK/RECOVERING/unreachable + penyebab di panel Fisik.
- **Gerakan natural**: lapisan gerak terkoordinasi (mata→kepala→badan→
  lengan→tangan), fase gesture (persiapan/antisipasi/utama/kontak/
  follow-through/pemulihan), arc tangan melengkung, IK siku/pergelangan,
  geser berat badan, idle kontekstual, bahasa tubuh emosi, micro acting,
  momentum/follow-through, timing bervariasi deterministik per karakter.
  Naskah bisa memakai maksud: `"maksud":{"maksud":"tunjuk","intensity":0.6}`
  (jalan/ambil/serahkan/dengarkan/tunjuk/pikir/menoleh/duduk/bangkit/bicara);
  JSON lama tetap kompatibel.
- Uji: `node scripts/uji-pengaturan.js` (52), `node scripts/uji-motion.js`
  (52), `xvfb-run -a node scripts/uji-pengaturan-browser.mjs`.

Referensi pola contoh resmi Three.js: `docs/REFERENSI-THREEJS.md`.
