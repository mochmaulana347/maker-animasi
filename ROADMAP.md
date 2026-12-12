# Roadmap Maker Animasi Kampung — Master Prompt 10 Phase

Struktur resmi pengembangan (user, 2026-12-12). Aturan utama:
jangan buat ulang dari nol, jangan rusak fitur yang jalan, pelajari
struktur dulu, tandai sudah ada/belum/perlu diperbaiki, jangan
duplikat sistem serupa, modular, semua fitur bisa lewat AI script/JSON,
kompatibilitas script lama, bukan UI simulasi, uji tiap tahap.
Karakter tetap blocky Minecraft. AI mengembangkan engine lewat source
code; produksi adegan cukup scene script JSON lewat API resmi.
Natural movement lebih penting daripada kompleksitas simulasi.
Tidak ada fitur palsu: setiap klaim punya runtime + uji.

Legenda status:
- ✅ sudah ada dari v1.5.0 (atau sebelumnya)
- 🟢 selesai tahap ini (v1.6.0)
- 🟡 sebagian / perlu diperbaiki
- ⬜ belum

Tahap berjalan: **Phase 1 + validator Phase 8 awal**. Phase lain tidak
dikerjakan sekaligus; urutan berikutnya mengikuti nomor phase kecuali
ada alasan produksi.

---

## Phase 1 — Animation Engine
- ✅ Anticipation/follow-through, secondary motion, idle/breathing,
  imperfection (kemiringan bawaan, langkah tidak identik)
- ✅ Walk/run/jump/crouch/sit/get-up (postur & gesture katalog)
- 🟢 Root motion: kecepatan langkah = kecepatan root (gait berbasis
  jarak tempuh), momentum akselerasi/deselerasi motion curve
- 🟢 Blending pose + state machine: idle/jalan/lari/berhenti/berbelok/
  lompat/jatuh/mendarat/duduk/berdiri/sandar/reaching/grabbing/
  holding/releasing, transisi sah tercatat
- 🟢 IK kaki + tangan dua sendi, foot locking stance, ground contact,
  terrain adaptation (tangga/rampa/platform `fisik.permukaan`)
- 🟢 Balance: pusat gravitasi ke kaki tumpu, condong lari/beban
- 🟢 Anti sliding/floating (stance terkunci secara konstruksi)
- 🟢 Collision CCD swept AABB + slide, pisah antarkarakter
- 🟢 Hand-object constraints: `interaksi` ambil/pegang/lepas
  (attachment properti), pintu (tangan ke handle), kursi (duduk
  mengikuti tinggi), meja (tangan menempel), sandar, dorong
- 🟢 Joint limits diterapkan ke pose akhir
- 🟡 Fall/landing: state ada, pose mendarat masih dari gesture lompat;
  perlu pose landing khusus + squash terukur
- 🟡 Collision AABB kasar per panggung, bukan mesh persis;
  penghalang presisi ditulis di naskah (`fisik.penghalang`)
- 🟡 Daun pintu belum berputar mengikuti tangan (tangan ke handle saja)
- ⬜ Ankle roll / toe-off (karakter blok tanpa telapak; batas model)

## Phase 2 — Character Intelligence
- ✅ Gaze/head/eye tracking: look-at mata dulu baru kepala, pendengar
  menatap pembicara, lirikan mikro
- ✅ Emotion + facial: 50 ekspresi piksel bergradasi, lip-sync vokal
- ✅ Body language + gesture library 92 gesture/postur, subtle acting
  (tangan diam, sedih menunduk, kaget tanpa tutup mulut)
- ✅ Emotional intensity (`ekspresiIntensitas`), timing kepala/badan/
  tangan berbeda (pegas leher, blend pose, gerbang gesture bicara)
- 🟡 Attention system: baru look-at dialog + `lihat` eksplisit;
  belum prioritas perhatian (suara/gerakan/objek baru)
- 🟡 Reaction system: ekspresi dari naskah; belum reaksi otomatis
  terhadap kejadian (pintu terbuka, benda jatuh)
- 🟡 Interaksi antarkarakter: hadap target, two-shot, pisah badan;
  belum serah-terima benda / sentuhan terkoordinasi

## Phase 3 — Cinematic Camera Director
- ✅ Establishing/medium/close-up/OTS/shot-reverse/wide/low/high/
  static, rule of thirds, 180°, camera director multi-shot
  (`kamera.shots`, tanpa ubah timeline), tracking/follow, dolly,
  pan, push-in/pull-out, reframing preset
- ✅ Focus + DOF kedalaman, rack focus, handheld shake terkontrol,
  focal length per preset (fov titik kamera panggung)
- 🟡 Eyeline: look-at karakter ada; eyeline matching antar-shot
  belum dicek otomatis
- 🟡 Negative space: preset wide; belum komposisi sadar ruang kosong
- ⬜ Camera collision (kamera menembus dinding), crane, orbit, tilt
  eksplisit, insert/reaction shot sebagai preset bernama,
  gerakan bermotivasi dari emosi adegan (sekarang dari naskah)

## Phase 4 — Environment
- ✅ Dynamic lighting siang/sore/malam, weather hujan/salju, fog/haze,
  volumetric shaft + dust, angin partikel, rim light, color grading
- 🟡 Day/night: mode per adegan berlanjut; belum transisi matahari
  bergerak dalam satu adegan
- 🟡 Surface interaction: permukaan fisik tangga/platform; belum
  jejak langkah (footstep traces) / cipratan per permukaan
- ⬜ Object state persistence & environment state (pintu tetap
  terbuka, benda berpindah antar-scene) — masuk Phase 6

## Phase 5 — Audio
- ✅ Lip-sync bentuk vokal, dialogue timing per baris, musik
  prosedural per suasana adegan, narasi TTS perangkat, sinkronisasi
  render (WAV musik sejajar timeline)
- ⬜ Footstep material (kontak stance Phase 1 siap jadi pemicu),
  spatial audio, ambience per panggung, interaction sound
  (pintu/kentongan), reverb ruangan, music timeline markers

## Phase 6 — Continuity
- ✅ Posisi/postur/ekspresi/properti berlanjut antar-adegan sampai
  diganti; suasana panggung/waktu/cuaca/musik berlanjut; anti-blink
  masuk/keluar frame; cut hanya saat ganti lokasi
- 🟡 Objek dipegang berlanjut (properti), tapi kondisi objek
  (terbuka/retak/berpindah) belum disimpan
- ⬜ Continuity checker antar-shot/scene: posisi/rotasi/animasi/
  emosi/lighting/camera state dibandingkan otomatis (validator)

## Phase 7 — AI Script Interpreter
- ✅ JSON API stabil deterministik, dokumentasi `docs/FORMAT-NASKAH.md`,
  validasi sebelum eksekusi, backward compat naskah lama
- 🟢 Schema versioning `versiApi` (didukung 2), unsupported warnings
  (field tak dikenal = peringatan, bukan rusak), error reporting
  schema, engine menghitung detail teknis (gait/IK/collision dari
  instruksi tingkat tinggi `ke`/`interaksi`)
- 🟡 JS API: `window.__maker` internal; belum API publik terdokumentasi
  untuk inject fungsi animasi reusable + event callback + markers

## Phase 8 — AI QC
- 🟢 Validator timeline: sliding, penetration lantai/dinding,
  floating, floating feet, teleport, akselerasi, sendi mustahil,
  root-motion mismatch, body intersection, kontak objek salah,
  transisi tidak natural — jenis/keparahan/timestamp/pesan/auto-fix
  aman; klik masalah lompat ke frame; QC putar 0.25/0.5/1/2x;
  visualisasi collider/kontak kaki/CG/jejak root/sendi
- 🟡 Broken IK: target tak tercapai ditandai di modul; belum masuk
  laporan validator panel
- ⬜ Camera collision, continuity, framing (kepala terpotong/ruang
  pandang), visual analysis preview (analisis frame render),
  penyebab + rekomendasi terstruktur per masalah

## Phase 9 — Production Workflow
- ✅ Story→script JSON→preview→render MP4; contoh naskah + katalog
  gesture/ekspresi sebagai motion library; preset cinematic;
  scene management per adegan multi-lokasi; project versioning git
- 🟡 Blocking: posisi/kamera dari naskah; belum mode blocking visual
  drag-and-drop; storyboard belum
- ⬜ Timeline graph editor, undo/redo, render queue/batch,
  retargeting (skeleton blok tunggal; nilai rendah), revision diff

## Phase 10 — Development Quality
- ✅ Modular per file `ui/modul/*`, error handling muat naskah,
  dokumentasi format + README, backup branch tiap rilis,
  CI Windows build installer, regresi validasi naskah lama
- 🟢 Uji otomatis fisik `scripts/uji-fisik.js` (57 cek skenario +
  validator masalah tanam + performa validator)
- 🟡 Performa banyak karakter: belum diukur formal di T480;
  visualisasi QC bisa dimatikan, validator sampling 15fps
- ⬜ Audit memory leak / double loop terjadwal; test suite CI
  (sekarang uji lokal sebelum rilis)

---

## Batas jujur v1.6.0
Karakter blok tidak punya telapak/jari: foot IK = IK dua sendi +
target kaki prosedural, bukan IK penuh ankle roll. Collision AABB
kasar per panggung, bukan mesh persis. Objek dibawa menempel tangan
(attachment), belum simulasi benda jatuh. Daun pintu statis.

## Aturan rilis
1. Backup branch versi sebelumnya sebelum mengubah engine.
2. Uji skenario nyata + regresi naskah lama; jangan klaim sebelum uji.
3. Naikkan versi, build installer lewat CI Windows, unduh & verifikasi.
4. Catat yang ditunda dengan jujur di sini.
