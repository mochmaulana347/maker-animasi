# Format Naskah Maker Animasi

Dokumen ini menjelaskan format file naskah (`.json`) untuk Maker Animasi.
Satu file naskah = satu video. Naskah menentukan panggung, pemeran, dan
rangkaian adegan (kamera, aksi, dialog, narasi, subtitle) yang akan
dirender maker menjadi video.

Contoh naskah utuh yang siap dipakai ada di folder `contoh/`:

- [`contoh/01-pos-ronda-malam.json`](../contoh/01-pos-ronda-malam.json) — pos ronda, malam, 40 detik
- [`contoh/02-warung-kopi-pagi.json`](../contoh/02-warung-kopi-pagi.json) — warung kopi, siang, 38 detik
- [`contoh/03-dalam-rumah.json`](../contoh/03-dalam-rumah.json) — dalam rumah, malam hujan, 42 detik
- [`contoh/04-kursi-kosong.json`](../contoh/04-kursi-kosong.json) — sedih, pos ronda malam, 56 detik (contoh gesture/postur/ekspresi)
- [`contoh/05-komedi-warung.json`](../contoh/05-komedi-warung.json) — komedi warung, tertawa/tepuk jidat/tos/joget, 36 detik
- [`contoh/06-pagi-kampung.json`](../contoh/06-pagi-kampung.json) — pagi kampung, menyapu/menyiram/naik motor, 37 detik
- [`contoh/07-warung-bu-sari.json`](../contoh/07-warung-bu-sari.json) — naskah panjang drama-komedi 4 menit, 31 adegan, 8 pemeran, pindah 5 lokasi

## Contoh minimal

Naskah paling kecil yang valid: satu pemeran, satu adegan.

```json
{
  "judul": "Sapa Pagi",
  "rasio": "9:16",
  "resolusi": 1080,
  "fps": 30,
  "panggung": "jalan-kampung",
  "waktu": "siang",
  "cuaca": "cerah",
  "gayaKarakter": "blok",
  "musik": { "jenis": "ceria", "volume": 0.4 },
  "pemeran": [
    { "id": "pakrt", "skin": "pak-rt", "posisi": [0, 0], "hadap": 0 }
  ],
  "adegan": [
    {
      "durasi": 5,
      "kamera": { "preset": "mata", "gerakan": "diam" },
      "aksi": [{ "pemeran": "pakrt", "animasi": "lambai" }],
      "dialog": [{ "pemeran": "pakrt", "teks": "Pagi, warga! Sehat semua, ya!" }],
      "narasi": "",
      "subtitle": "Pagi, warga!"
    }
  ]
}
```

Untuk video utuh, tambahkan adegan sampai total durasi sesuai target
(umumnya 30–45 detik).

## Struktur umum

```json
{
  "judul": "...",
  "rasio": "9:16",
  "resolusi": 1080,
  "fps": 30,
  "panggung": "pos-ronda",
  "waktu": "malam",
  "cuaca": "cerah",
  "gayaKarakter": "blok",
  "musik": { "jenis": "malam", "volume": 0.35 },
  "pemeran": [
    { "id": "pakrt", "skin": "pak-rt", "posisi": [-2, 0], "hadap": 90 }
  ],
  "adegan": [
    {
      "durasi": 6,
      "kamera": { "preset": "lebar", "gerakan": "diam" },
      "aksi": [{ "pemeran": "pakrt", "animasi": "ngobrol" }],
      "dialog": [{ "pemeran": "pakrt", "teks": "Malam ini kampung kita aman." }],
      "narasi": "",
      "subtitle": ""
    }
  ]
}
```

Semua field tingkat atas wajib ada. Nilai string harus persis seperti yang
tertera di dokumen ini (huruf kecil, tanda hubung `-` bila ada) — nilai di
luar daftar tidak valid.

## Field tingkat atas

| Field | Tipe | Nilai valid | Keterangan |
| --- | --- | --- | --- |
| `judul` | string | bebas | Judul video. |
| `rasio` | string | `"9:16"`, `"16:9"`, `"1:1"` | Rasio gambar. `9:16` untuk vertikal (TikTok/Reels/Shorts), `16:9` untuk horizontal, `1:1` untuk persegi. |
| `resolusi` | angka | `720`, `1080` | Sisi terpanjang video dalam piksel. |
| `fps` | angka | `30` | Frame per detik. |
| `panggung` | string | lihat daftar panggung | Lokasi awal cerita. Adegan boleh pindah lokasi lewat field `panggung` per adegan (lihat "Pindah lokasi antar adegan"). |
| `waktu` | string | `"siang"`, `"sore"`, `"malam"` | Suasana cahaya. Pagi hari ditulis `"siang"`. |
| `cuaca` | string | `"cerah"`, `"hujan"`, `"salju"` | Efek cuaca di panggung. |
| `gayaKarakter` | string | `"blok"`, `"stickman"`, `"2d"` | Gaya gambar semua pemeran. `"2d"` = kartun 2D modular hybrid di dunia 3D. |
| `musik` | objek | lihat di bawah | Musik latar. |
| `pemeran` | array | minimal 1 pemeran | Daftar karakter yang tampil. |
| `adegan` | array | minimal 1 adegan | Rangkaian adegan, dimainkan berurutan. |

### Panggung

| Nilai | Lokasi |
| --- | --- |
| `"jalan-kampung"` | Jalan di tengah kampung |
| `"pos-ronda"` | Pos ronda / pos kamling |
| `"warung-kopi"` | Warung kopi |
| `"dalam-rumah"` | Interior rumah |
| `"mushola"` | Mushola |
| `"bengkel"` | Bengkel / tambal ban |
| `"minimarket"` | Minimarket |
| `"lapangan"` | Lapangan desa |
| `"puskesmas"` | Puskesmas |
| `"balai-desa"` | Balai desa / pendopo |

### Musik

```json
"musik": { "jenis": "ceria", "volume": 0.4 }
```

| Field | Tipe | Nilai valid | Keterangan |
| --- | --- | --- | --- |
| `jenis` | string | `"ceria"`, `"tenang"`, `"malam"`, `"sedih"`, `"tanpa"` | Jenis musik latar. `"tanpa"` berarti tanpa musik. |
| `volume` | angka | `0.0` – `1.0` | Volume musik. Untuk video berdialog, pakai sekitar `0.3`–`0.5` agar tidak menenggelamkan suara. |

## Pemeran

Setiap pemeran adalah satu karakter yang tampil di panggung:

```json
{ "id": "pakrt", "skin": "pak-rt", "posisi": [-2, 0], "hadap": 90 }
```

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `id` | string | Nama panggilan unik pemeran di dalam naskah ini. Dipakai untuk merujuk pemeran di `aksi`, `dialog`, dan `kamera.target`. Gunakan huruf kecil tanpa spasi, misalnya `"pakrt"`, `"ibu"`, `"ojol"`. Setiap `id` hanya boleh dipakai satu pemeran. |
| `skin` | string | Penampilan karakter, dari daftar skin di bawah. |
| `posisi` | `[x, z]` | Posisi awal pemeran di panggung (lihat "Posisi dan arah hadap"). |
| `hadap` | angka | Arah hadap awal dalam derajat, `0`–`359` (lihat "Posisi dan arah hadap"). |

Field opsional pemeran: `nama` (nama tampil di subtitle dialog) dan `y`
(ketinggian awal, mis. `0.98` untuk duduk di bangku pos ronda, `0.88` di
atas panggung kayunya). Field opsional tingkat atas: `"figuran": false`
untuk mematikan warga latar bawaan panggung (cocok untuk adegan sepi/sedih).

Sebaiknya satu naskah memakai 2–4 pemeran agar panggung tidak penuh dan
cerita mudah diikuti.

### Daftar skin

Skin yang tersedia (26):

| Kelompok | Skin |
| --- | --- |
| Warga kampung | `pak-rt`, `bapak-ronda`, `bapak-warung`, `ibu-daster`, `ibu-kerudung`, `petani-lokal`, `kakek-sarung`, `nenek-kebaya` |
| Pekerja | `mas-ojol`, `satpam`, `mbak-kasir`, `bapak-kantor`, `mekanik`, `baker`, `pemadam`, `petani` |
| Anak & remaja | `anak-sd`, `anak-smp`, `anak-sekolah`, `skater-cowo`, `skater-cewe`, `gamer-cowo`, `gamer-cewe` |
| Lainnya | `pink-hoodie`, `streetwear`, `kakek` |

Daftar lengkapnya, persis seperti yang harus ditulis di naskah:

```text
pak-rt, bapak-ronda, bapak-warung, ibu-daster, ibu-kerudung, mas-ojol,
satpam, petani-lokal, anak-sd, anak-smp, mbak-kasir, kakek-sarung,
nenek-kebaya, bapak-kantor, pink-hoodie, streetwear, mekanik, petani,
kakek, baker, skater-cowo, skater-cewe, gamer-cowo, gamer-cewe,
pemadam, anak-sekolah
```

### Posisi dan arah hadap

Posisi ditulis `[x, z]` dalam satuan dunia panggung:

- `x` adalah posisi kiri–kanan: negatif ke kiri, positif ke kanan.
- `z` adalah posisi depan–belakang: negatif menjauhi kamera (ke belakang
  panggung), positif mendekati kamera (ke depan panggung).
- Rentang **-8 sampai 8** untuk `x` dan `z` adalah area aman di tengah
  panggung. Pemeran yang "masuk" ke adegan bisa dimulai dari tepi,
  misalnya `x` = `7.5` atau `-7.5`, lalu berjalan ke tengah.
- Beri jarak antar pemeran minimal sekitar `1.2` satuan agar badan mereka
  tidak tumpang tindih. Contoh: dua orang ngobrol di `[-1.5, 0]` dan
  `[1.5, 0]`.

Arah hadap (`hadap`) dalam derajat:

| Nilai | Menghadap |
| --- | --- |
| `0` | Kamera (ke depan panggung) |
| `90` | Kanan panggung |
| `180` | Membelakangi kamera (ke belakang panggung) |
| `270` | Kiri panggung |

Jadi dua pemeran yang saling berhadapan: yang di kiri `hadap: 90`, yang di
kanan `hadap: 270`. Pemeran yang bicara ke penonton: `hadap: 0`.

Posisi pemeran berlanjut antar adegan: posisi akhir di satu adegan adalah
posisi awal di adegan berikutnya. Aksi `jalan`/`lari` mengubah posisi;
animasi lain tidak memindahkan pemeran.

## Adegan

`adegan` adalah array adegan yang dimainkan berurutan. Total durasi video
adalah jumlah `durasi` semua adegan.

```json
{
  "durasi": 6,
  "kamera": { "preset": "mata", "gerakan": "diam" },
  "aksi": [
    { "pemeran": "pakrt", "animasi": "jalan", "ke": [0, 0] },
    { "pemeran": "badrun", "animasi": "duduk" }
  ],
  "dialog": [
    { "pemeran": "pakrt", "teks": "Pak Badrun, ronda kok tidur?" }
  ],
  "narasi": "",
  "subtitle": "Ronda kok tidur?"
}
```

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `durasi` | angka | Lama adegan dalam detik. Untuk cerita pendek, 5–8 detik per adegan dan 5–7 adegan biasanya pas untuk total 30–45 detik. |
| `kamera` | objek | Sudut dan gerakan kamera selama adegan (lihat "Kamera"). |
| `aksi` | array | Animasi tiap pemeran selama adegan (lihat "Aksi"). Boleh kosong `[]` bila tidak ada yang bergerak khusus. |
| `dialog` | array | Baris dialog yang diucapkan berurutan (lihat "Dialog"). Boleh kosong `[]`. |
| `narasi` | string | Teks narasi yang dibacakan TTS. Kosongkan (`""`) bila tidak ada narasi. |
| `subtitle` | string | Teks subtitle besar di layar. Kosongkan (`""`) bila tidak ada. |

Semua field adegan wajib ada, termasuk `narasi` dan `subtitle` yang kosong.

### Pindah lokasi antar adegan (naskah panjang)

Adegan boleh membawa field suasana opsional: `panggung`, `waktu`, `cuaca`,
`musik` (`{jenis, volume}`), dan `figuran` (true/false). Nilainya menimpa
bawaan naskah dan **berlanjut ke adegan berikutnya sampai diganti lagi** —
jadi cukup tulis sekali saat lokasi/suasana berubah. Musik ikut berganti
jenisnya mengikuti adegan. Contoh: adegan rapat malam hujan di pos ronda
lalu adegan berikutnya pagi cerah di warung:

```json
{ "durasi": 8, "panggung": "pos-ronda", "waktu": "malam", "cuaca": "hujan",
  "musik": { "jenis": "malam", "volume": 0.38 }, "tampil": ["pakrt", "badrun"],
  "kamera": { "preset": "lebar", "gerakan": "dolly-maju" },
  "aksi": [ ... ], "dialog": [ ... ], "narasi": "", "subtitle": "" }
```

Field `tampil` (array `id` pemeran) menentukan siapa saja yang hadir di
adegan itu; tanpa field ini semua pemeran tampil.

**Anti-teleport (kontinuitas film):** karakter tidak pernah muncul/hilang
tiba-tiba di depan kamera. Pemeran yang baru masuk `tampil` di lokasi yang
sama akan **jalan masuk dari luar frame**; yang hilang di adegan berikutnya
**jalan keluar frame dulu** baru tidak tampil. Aksi `posisi: [x, z]` hanya
pindah seketika saat **cut ke lokasi baru** (awal adegan + `panggung`
berganti); di lokasi yang sama, `posisi` berarti jalan ke sana dengan tempo
normal. Tanpa `durasi`, kecepatan jalan bawaan ~1,55 satuan/detik (lari
~3,4) seperti manusia sungguhan — natural itu proporsional, bukan lambat.

### Kamera

Kamera mengikuti disiplin film drama: kebanyakan shot **diam** (static),
gerakan hanya bila bermotivasi mengikuti aksi, subjek di sepertiga frame
(rule of thirds) dengan headroom wajar, dan percakapan dua orang tidak
pernah melompat sisi sumbu (aturan 180 derajat).

```json
"kamera": { "preset": "shot-reverse", "gerakan": "diam",
            "target": "pakrt", "lawan": "badrun" }
```

| Field | Nilai valid | Keterangan |
| --- | --- | --- |
| `preset` | `"establishing"`, `"wide"`, `"medium"`, `"two-shot"`, `"close-up"`, `"over-shoulder"`, `"shot-reverse"`, `"low-angle"`, `"high-angle"`, `"static"` (+ lama `"lebar"`, `"mata"`, `"dekat"`, `"atas"`) | Jenis shot. `wide` = lokasi/kesendirian, `low-angle` = karakter dominan, `static` = kamera benar-benar diam tanpa handheld (sedih/tegang). |
| `gerakan` | `"diam"`, `"push-in"`, `"pull-out"`, `"dolly-maju"`, `"dolly-mundur"`, `"pan-kiri"`, `"pan-kanan"`, `"zoom-in"`, `"zoom-out"`, `"follow"`, `"handheld"`, `"tilt-naik"`, `"tilt-turun"`, `"rack-focus"` | Bawaan `"diam"`. Dolly/pan bergerak kecil dan pelan. Hindari zoom sembarangan; potong (cut) ke shot lebih dekat lebih filmis. |
| `target` | `id` pemeran | Subjek shot (medium/close-up/shot-reverse/over-shoulder/two-shot/follow). |
| `lawan` | `id` pemeran | Lawan bicara subjek. Wajib untuk `two-shot`, `over-shoulder`, `shot-reverse`: menentukan sumbu percakapan. |
| `sisi` | `"kiri"` (bawaan) / `"kanan"` | Sisi sumbu tempat kamera berada. Tulis sama di semua adegan satu percakapan agar tidak melanggar aturan 180 derajat. |
| `fokus` | `id` pemeran / `[x, z]` / angka jarak | Focus target depth of field. Bawaan = `target` shot. |
| `fokusDari`, `fokusMulai`, `fokusDurasi` | sama seperti `fokus` / detik | Rack focus: dengan `gerakan: "rack-focus"`, fokus berpindah dari `fokusDari` ke `fokus` mulai `fokusMulai` selama `fokusDurasi` (mis. wajah → pintu/orang yang datang). |
| `shots` | array `{mulai, preset, target, lawan, gerakan, fokus}` | Camera director: daftar shot dalam satu adegan; tiap shot menimpa kamera adegan mulai detik `mulai`. Panel menampilkan daftarnya untuk lompat antar shot. |

Panduan memilih shot:

- **Lokasi baru:** `establishing` + `diam` satu adegan (atau `two-shot`
  bila langsung dialog), supaya penonton tahu kita di mana.
- **Dialog dua orang:** `two-shot` dulu, lalu bergantian
  `shot-reverse` dengan `target` = yang bicara, `lawan` = lawan bicaranya.
  Eyeline dan sisi sumbu dijaga engine.
- **Satu orang bicara/beraksi:** `medium` + `target`.
- **Momen emosional penting saja:** `close-up` + `target`. Jangan sering.
- **Kedalaman foreground:** `over-shoulder` — bahu lawan di depan frame,
  wajah target di sepertiga frame.
- **Pemeran berjalan jauh:** `establishing` diam membiarkan dia masuk/
  keluar frame (cut on action), atau `follow` seperlunya.
- Jangan menggerakkan kamera di semua adegan; shot diam adalah bawaan film.
- **Kamera bercerita:** close-up untuk emosi, wide untuk lokasi/kesendirian,
  over-shoulder untuk percakapan, low-angle untuk dominasi, static untuk
  sedih/tegang. Handheld sangat halus menyala bawaan dari panel (preset
  `static` mematikannya).
- **Mood grading per adegan:** field adegan `"mood"`: `"hangat"`, `"dingin"`,
  `"sedih"`, `"tegang"`, `"pagi"`, `"malam"`, `"netral"` (berlanjut sampai
  diganti) — highlight hangat / bayangan dingin halus mengikuti suasana.
- **Look-at:** aksi `"lihat": "<id pemeran>"` atau `"lihat": [x, z]` membuat
  mata lalu kepala mengikuti orang/objek itu; `"lihat": null` melepasnya.
  Tanpa field ini, pendengar otomatis menatap pembicara (sesekali
  mengalihkan pandangan, seperti manusia).

### Aksi

Setiap aksi memberi satu animasi ke satu pemeran selama adegan:

```json
{ "pemeran": "ojol", "animasi": "jalan", "ke": [3, 1] }
```

| Field | Keterangan |
| --- | --- |
| `pemeran` | `id` pemeran yang beraksi. Harus ada di daftar `pemeran`. |
| `animasi` | Salah satu animasi dari daftar di bawah. |
| `ke` | Posisi tujuan `[x, z]`. **Wajib** untuk animasi `jalan` dan `lari`; untuk animasi lain field ini tidak ditulis. |

Animasi dasar yang tersedia:

| Animasi | Keterangan |
| --- | --- |
| `idle` | Berdiri hidup: napas, berat badan bergeser, tangan bergerak halus |
| `jalan` | Berjalan ke posisi `ke` |
| `lari` | Berlari ke posisi `ke` |
| `ngobrol` | Bicara natural: tangan kebanyakan diam, sesekali gerakan kecil setinggi perut, angguk sangat kecil. Cocok untuk yang sedang dialog |

#### Preset natural

Gesture ditahan berakting kecil untuk keseharian: `menunggu` (berat badan
pindah, sesekali menoleh), `mendengarkan` (angguk sangat kecil tidak
beraturan), `berpikir` (tatapan bawah-samping), `gugup`, `melihat-sekitar`,
`menoleh` (kepala dulu, badan menyusul), `melihat-benda`. Emosi otomatis
tidak mengangkat tangan ke wajah/dada: sedih = menunduk diam, kaget = mata
lebar + kepala mundur sedikit, tertawa = bahu berguncang kecil.

Panel **Cinematic** mengatur intensitas cinematic keseluruhan, intensitas
gerakan, kehalusan animasi, depth of field, film grain, motion blur,
partikel atmosfer, dan intensitas cahaya — semua bisa dimatikan (0) demi
performa; bawaan ringan.

#### Postur, gesture, ekspresi (field aksi tambahan)

Satu aksi boleh menggabungkan `postur` + `gesture` + `ekspresi` sekaligus,
dan satu pemeran boleh punya **beberapa aksi dalam satu adegan** yang
berurutan memakai field `mulai` (detik sejak awal adegan) dan `durasi`
(lama gesture/langkah jalan). Postur dan ekspresi **berlanjut antar
adegan** sampai diganti — pemeran yang duduk tetap duduk di adegan
berikutnya. Transisi antar postur/gesture melebur halus, tidak patah.

```json
"aksi": [
  { "pemeran": "kakek", "postur": "duduk-sedih", "ekspresi": "sedih",
    "gesture": "pegang-cangkir" },
  { "pemeran": "kakek", "gesture": "usap-air-mata", "mulai": 4.4, "durasi": 2.4 }
]
```

| Field | Nilai | Keterangan |
| --- | --- | --- |
| `postur` | `berdiri`, `duduk`, `duduk-lantai`, `duduk-sila`, `duduk-selonjor`, `jongkok`, `setengah-berdiri`, `bersandar`, `bersandar-dinding`, `membungkuk`, `berlutut`, `tiduran`, `berbaring-miring`, `berbaring-tengkurap`, `berdiri-satu-kaki`, `sedih`, `duduk-sedih` | Pose badan yang ditahan. `duduk` = di bangku (atur `y`), `duduk-sila`/`duduk-lantai` = bersila, `duduk-selonjor` = kaki lurus, `jongkok`, `bersandar-dinding`, `berbaring-miring`/`berbaring-tengkurap`, `berdiri-satu-kaki`, `sedih` = bahu turun menunduk |
| `gesture` | lihat katalog di bawah | Gerakan tangan/badan. `null` untuk melepas gesture yang ditahan |
| `ekspresi` | lihat katalog ekspresi di bawah | Wajah piksel kotak ala lembar referensi (mata persegi + pupil kotak, alis tebal miring, mulut piksel, rona garis pink, air mata blok) digambar ke tekstur skin + bahasa tubuh. Berkedip otomatis, mulut bergerak mengikuti bunyi dialog, transisi melebur |
| `ekspresiIntensitas` | angka `0`–`1` | Kekuatan ekspresi (bawaan `1`). `0.4` = sedih tipis, `1` = menangis penuh |
| `lirikan` | `[x, y]` masing-masing `-1`–`1` | Arah lirikan mata. `x` positif = ke kanan pemeran, `y` positif = ke bawah. `null` = kembali mengikuti ekspresi |
| `aksen` | `keringat`, `air-mata`, `gemetar`, `marah`, `bingung`, `rasa-malu`, `panik`, `kaget`, `tanda-seru`, `bintang`, `zzz` atau array, atau `null` | Simbol piksel di atas kepala mengikuti pemeran. Bila tidak ditulis, aksen otomatis dari ekspresi (mengantuk → `zzz`, bingung → `bingung`, heran/terkejut → `tanda-seru`, marah/kesal/jengkel → `marah`, dingin/bangga/berharap → `bintang`, panik/pusing/deg-degan → `gemetar`). Tulis `null` untuk mematikan aksen otomatis. Alias: `?`=`bingung`, `!`=`tanda-seru`, `urat-marah`=`marah`, `petir`=`kaget` |
| `properti` | `piring`, `cangkir`, `sapu`, `pel`, `ember`, `wajan`, `kardus`, `hp`, `buku`, `pensil`, `uang`, `timbangan`, `pisau`, `kain`, `gembor`, `mangkuk-pakan`, `kentongan`, `payung`, `tas`, `senter`, `bola`, `motor`, `sepeda`, `gerobak` atau `null` | Benda di tangan. Bawaan otomatis mengikuti gesture (menyapu → sapu, naik-motor → motor). Tulis `null` untuk tangan kosong |
| `mulai` | angka detik | Kapan aksi ini mulai di dalam adegan (bawaan `0`) |
| `durasi` | angka detik | Lama gesture atau lama langkah (bawaan: durasi alami gesture / sisa adegan) |
| `target` | `id` pemeran | Pemeran menghadap ke pemeran ini (mis. untuk `tepuk-bahu`) |
| `y` | angka | Ketinggian tujuan saat `ke`, mis. naik ke panggung pos ronda `0.88` |

Katalog ekspresi wajah gaya piksel kotak (50 ekspresi lembar referensi + klasik; juga bisa diklik untuk pratinjau di panel **Katalog gesture & wajah**):

**Ekspresi Dasar:** `netral`, `senang`, `tersenyum`, `menyeringai`, `mata-tertutup`, `malu`, `datar`, `sedih`, `menangis`, `kaget`.

**Emosi Lainnya:** `marah`, `kesal`, `jengkel`, `panik`, `takut`, `cemas`, `curiga`, `sinis`, `skeptis`, `mager`.

**Ekspresi Detail:** `pusing`, `lelah`, `mengantuk`, `bingung`, `heran`, `terkejut-ringan`, `terkejut-berat`, `malu-banget`, `deg-degan`, `takut-banget`.

**Ekspresi Sosial:** `senyum-malu`, `canggung`, `terima-kasih`, `menunjuk`, `mengangguk`, `menggeleng`, `kekeh`, `senyum-sombong`, `sungkan`, `dingin`.

**Ekspresi Ekstrem:** `teriak`, `sakit`, `muntah`, `kesakitan`, `meringis`, `nangis-histeris`, `takut-parah`, `shock`, `pingsan`, `mati`.

**Klasik:** `senyum`, `senyum-lebar`, `tertawa`, `terharu`, `bangga`, `jijik`, `berharap`, `lega`, `cemburu`, `sombong`, `pasrah`.

Alias ekspresi yang juga diterima: `ngantuk` = `mengantuk`, `nangis` = `menangis`, `terkejut` = `terkejut-ringan`, `mata-merem` = `mata-tertutup`. Detail mata lembar referensi terwakili lewat ekspresi: Normal (`netral`), Setengah (`mager`/`lelah`), Menyipit (`curiga`/`sinis`), Mata Lucu (`senang`/`berharap`), Mata Marah (`marah`/`jengkel`), spiral (`pusing`), X (`sakit`/`mati`), putih (`shock`/`takut-parah`). Detail mulut: Normal, Senang, Terbuka, Gigi, Serius, Sedih mengikuti ekspresi dan lip-sync dialog.

Katalog gesture per kelompok (juga bisa diklik untuk pratinjau di panel
**Katalog gesture & wajah** di aplikasi):

**Keseharian:** `makan`, `minum`, `menyapu`, `mengepel`, `mencuci`, `memasak`, `mengangkat-barang`, `mendorong-gerobak`, `naik-motor`, `bersepeda`, `mengetik-hp`, `menelepon`, `membaca`, `menulis`, `berhitung-uang`, `menimbang`, `memotong`, `menjahit`, `menyiram-tanaman`, `memberi-makan`.

**Sosial:** `lambai`, `lambai-pelan`, `lambai-dua-tangan`, `jabat-tangan`, `tos`, `peluk`, `cium-tangan`, `membungkuk-hormat`, `tepuk-tangan`, `acung-jempol`, `jempol-dua`, `jari-hati`, `mengajak`, `menolak`, `mengiyakan-semangat`, `angguk`, `angguk-lemah`, `geleng`, `geleng-pelan`, `geleng-keras`, `angkat-bahu`, `garuk-kepala`, `tepuk-jidat`, `tutup-mulut-kaget`, `bisik-bisik`, `tepuk-bahu`, `serahkan`, `menunjuk`.

**Emosi & Aksi:** `lompat`, `lompat-kegirangan`, `joget`, `berlari-panik`, `jatuh-tersandung`, `bangun`, `mendorong`, `menarik`, `menendang-bola`, `menangkap`, `melempar`, `memanjat`, `mengintip`, `bersembunyi`, `mengendap`, `menunjuk-langit`, `melihat-jam`, `menunggu-gelisah`, `mondar-mandir`, `usap-air-mata`, `tutup-wajah`, `pegang-dada`, `usap-dada`, `menengadah`, `tunduk`, `tangan-di-pipi`.

**Ibadah & Adat:** `berdoa`, `sujud`, `rukuk`, `salam`, `sungkem`.

**Ditahan:** `tangan-belakang`, `tangan-saku`, `pegang-cangkir`, `silang-tangan`, `tangan-di-lutut`, `pegang-kentongan`, `pegang-sapu`, `pegang-payung`, `pegang-tas`, `pegang-senter`, `pegang-bola`, `pegang-buku`, `pegang-hp`.

Gesture sekali jalan main sekali lalu kembali ke postur; gesture
**Ditahan** (dan `berdoa`, `sujud`, `rukuk`, `naik-motor`, `bersepeda`,
`mendorong-gerobak`, `mengendap`, `berlari-panik`, `mengetik-hp`,
`menelepon`, `membaca`) terus sampai diganti gesture lain atau
`gesture: null`. Properti tangan muncul otomatis: `piring`, `cangkir`, `sapu`, `pel`, `ember`, `wajan`, `kardus`, `hp`, `buku`, `pensil`, `uang`, `timbangan`, `pisau`, `kain`, `gembor`, `mangkuk-pakan`, `kentongan`, `payung`, `tas`, `senter`, `bola`, `motor`, `sepeda`, `gerobak`.

Gerakan berpindah tempat khusus memakai `animasi` + `ke`:
`naik-motor`, `bersepeda`, `mendorong-gerobak`, `mengendap`,
`berlari-panik` — pemeran bergerak ke `ke` sambil berpose sesuai.

Nilai lama `animasi: "duduk"`, `"lambai"`, `"angguk"`, `"geleng"`,
`"lompat"` tetap diterima (dianggap postur/gesture yang sama).

Aturan penulisan aksi:

- Tulis aksi untuk semua pemeran yang tampil di adegan itu, supaya jelas
  siapa melakukan apa. Pemeran yang hanya diam cukup dibiarkan — idle-nya
  hidup, dan postur/ekspresi terakhirnya berlanjut sendiri.
- Pemeran yang sedang bicara cocok memakai `ngobrol` atau gesture tangan;
  lawan bicaranya `angguk`/`geleng-pelan`/postur mendengarkan.
- Jarak `jalan`/`lari` harus masuk akal dengan `durasi` langkahnya: jangan
  menyuruh pemeran menyeberangi seluruh panggung (dari `-7` ke `7`) dalam
  3 detik.
- Posisi tujuan `ke` juga harus di dalam rentang aman -8 sampai 8 dan
  tidak menabrak posisi pemeran lain.
- Untuk adegan sedih: postur `duduk-sedih`/`sedih`, ekspresi `sedih`,
  gesture pelan (`usap-air-mata`, `tunduk`, `pegang-dada`, `menengadah`,
  `berdoa`), kamera `dekat` dengan `target` pemeran + `zoom-in` pelan,
  musik `sedih`, dan `"figuran": false` supaya panggung sepi.

### Dialog

```json
"dialog": [
  { "pemeran": "pakrt", "teks": "Ronda kok tidur, Pak?" },
  { "pemeran": "badrun", "teks": "Ini strategi, Pak RT." }
]
```

- `pemeran` adalah `id` pemeran yang bicara; harus ada di daftar
  `pemeran`.
- Baris dialog diucapkan berurutan sesuai urutan di array.
- Boleh kosong (`[]`) untuk adegan tanpa dialog, misalnya adegan pembuka
  yang hanya diisi narasi.
- Patokan panjang: ucapan normal sekitar 2 kata per detik. Adegan 6 detik
  cukup untuk total dialog sekitar 10–12 kata. Dialog yang terlalu panjang
  untuk durasinya akan terasa terburu-buru; pecah ke adegan berikutnya
  atau naikkan `durasi`.
- Tulis dialog seperti orang bicara sehari-hari: pendek, natural, satu
  gagasan per baris.

### Narasi dan subtitle

- `narasi` dibacakan TTS sebagai suara narator. Cocok untuk pembuka dan
  penutup cerita. Kosongkan (`""`) bila adegan sudah penuh dialog —
  narasi dan dialog panjang dalam satu adegan akan bertabrakan.
- `subtitle` adalah teks besar di layar, cocok untuk hook atau punchline.
  Tulis pendek, sekitar 2–6 kata, dan jangan menyalin persis dialog.
  Kosongkan (`""`) di adegan yang tidak membutuhkannya; subtitle di setiap
  adegan justru mengganggu.

## Aturan validasi

Naskah dianggap valid bila semua ini terpenuhi:

1. File adalah JSON yang sah (tanda kutip ganda, tanpa koma berlebih di
   akhir array/objek, tanpa komentar).
2. Semua field tingkat atas ada: `judul`, `rasio`, `resolusi`, `fps`,
   `panggung`, `waktu`, `cuaca`, `gayaKarakter`, `musik`, `pemeran`,
   `adegan`.
3. Setiap nilai enum (`rasio`, `panggung`, `waktu`, `cuaca`,
   `gayaKarakter`, `musik.jenis`, `kamera.preset`, `kamera.gerakan`,
   `animasi`, `skin`) persis salah satu nilai valid di dokumen ini.
4. `resolusi` adalah `720` atau `1080`; `fps` adalah `30`;
   `musik.volume` antara `0.0` dan `1.0`.
5. Setiap `id` pemeran unik; setiap rujukan `pemeran` di `aksi`/`dialog`
   dan `target` di kamera adalah `id` yang terdaftar.
6. Setiap adegan punya `durasi`, `kamera`, `aksi`, `dialog`, `narasi`,
   dan `subtitle`.
7. Aksi `jalan`/`lari` punya `ke`; gerakan kamera `follow` punya
   `target`.
8. Semua posisi (`posisi` dan `ke`) berada di rentang -8 sampai 8.

## Tips menulis cerita 30–45 detik

- Struktur yang enak: **pembuka** (narasi + kamera lebar) → **masalah/
  kejadian lucu** (2–3 adegan dialog) → **punchline** (kamera dekat) →
  **penutup hangat** (narasi + kamera lebar dolly-mundur).
- 5–7 adegan, masing-masing 5–8 detik. Jumlahkan `durasi` sebelum selesai;
  totalnya harus sesuai target.
- Satu panggung, 2–4 pemeran. Cerita pendek tidak butuh banyak tokoh.
- Perhatikan kesinambungan posisi: pemeran yang berjalan ke `[3, 1]` di
  adegan 3 masih berada di `[3, 1]` pada adegan 4.
- Hadapkan pemeran ke lawan bicaranya (`90`/`270`) atau ke kamera (`0`)
  untuk kalimat penutup.
- Beri jeda visual: tidak semua adegan harus penuh dialog. Satu adegan
  pembuka berisi narasi saja membuat cerita bernapas.

## Kesalahan umum

| Kesalahan | Akibat |
| --- | --- |
| Koma berlebih setelah item terakhir array/objek | JSON tidak bisa dibaca |
| Tanda kutip tunggal (`'...'`) | JSON tidak bisa dibaca |
| Nilai enum salah ketik, misalnya `"pos_ronda"` atau `"Malam"` | Nilai tidak dikenali |
| `pemeran` di aksi/dialog memakai nama yang tidak ada di daftar `pemeran` | Rujukan menggantung |
| Aksi `jalan` tanpa `ke` | Pemeran tidak tahu harus ke mana |
| Kamera `follow` tanpa `target` | Kamera tidak tahu siapa yang diikuti |
| Posisi di luar -8..8 | Pemeran keluar panggung |
| Dialog 30 kata dalam adegan 4 detik | Ucapan tidak muat dalam durasi |
| Dua pemeran di posisi yang sama | Badan tumpang tindih |

## Untuk AI lain

Bagian ini berisi prompt siap salin. Berikan prompt di bawah ini ke AI mana
pun (ganti bagian dalam kurung siku), dan AI itu akan menulis naskah JSON
yang valid sesuai format di dokumen ini.

```text
Kamu adalah penulis naskah untuk Maker Animasi, aplikasi pembuat video
animasi pendek. Tulislah satu naskah dalam format JSON persis seperti
spesifikasi di bawah ini.

Tema cerita: [TULIS TEMA, mis. "Pak RT ronda malam menemukan warga yang
tidur di pos"]
Total durasi target: [30-45] detik
Rasio video: [9:16 / 16:9 / 1:1]

Keluarkan HANYA JSON yang valid. Tanpa penjelasan, tanpa teks pembuka
atau penutup, tanpa pagar kode markdown (```).

STRUKTUR JSON (semua field wajib ada):

{
  "judul": "judul video",
  "rasio": "9:16" | "16:9" | "1:1",
  "resolusi": 720 | 1080,
  "fps": 30,
  "panggung": "jalan-kampung" | "pos-ronda" | "warung-kopi" |
              "dalam-rumah" | "mushola" | "bengkel" | "minimarket" |
              "lapangan" | "puskesmas" | "balai-desa",
  "waktu": "siang" | "sore" | "malam",
  "cuaca": "cerah" | "hujan" | "salju",
  "gayaKarakter": "blok" | "stickman" | "2d",
  "musik": { "jenis": "ceria" | "tenang" | "malam" | "sedih" | "tanpa",
             "volume": angka 0.0-1.0 },
  "pemeran": [
    { "id": "idunik", "skin": "nama-skin",
      "posisi": [x, z], "hadap": derajat }
  ],
  "adegan": [
    {
      "durasi": detik,
      "kamera": { "preset": "lebar" | "mata" | "dekat" | "atas",
                  "gerakan": "diam" | "dolly-maju" | "dolly-mundur" |
                             "pan-kiri" | "pan-kanan" | "zoom-in" |
                             "zoom-out" | "follow",
                  "target": "idPemeran" },
      "aksi": [
        { "pemeran": "idPemeran",
          "animasi": "idle" | "jalan" | "lari" | "ngobrol",
          "postur": "berdiri" | "duduk" | "duduk-lantai" | "duduk-sila" | "duduk-selonjor" | "jongkok" | "setengah-berdiri" | "bersandar" | "bersandar-dinding" | "membungkuk" | "berlutut" | "tiduran" | "berbaring-miring" | "berbaring-tengkurap" | "berdiri-satu-kaki" | "sedih" | "duduk-sedih",
          "gesture": "lambai" | "lambai-pelan" | "menunjuk" | "usap-air-mata" | "tutup-wajah" |
                     "pegang-dada" | "angkat-bahu" | "tepuk-bahu" | "serahkan" |
                     "garuk-kepala" | "menengadah" | "tunduk" | "angguk" | "angguk-lemah" |
                     "geleng" | "geleng-pelan" | "lompat" | "acung-jempol" | "tepuk-tangan" |
                     "usap-dada" | "tangan-di-pipi" | "makan" | "minum" | "menyapu" |
                     "mengepel" | "mencuci" | "memasak" | "mengangkat-barang" |
                     "berhitung-uang" | "menimbang" | "memotong" | "menjahit" |
                     "menyiram-tanaman" | "memberi-makan" | "menulis" | "jabat-tangan" |
                     "tos" | "peluk" | "cium-tangan" | "membungkuk-hormat" |
                     "lambai-dua-tangan" | "jempol-dua" | "jari-hati" | "mengajak" |
                     "menolak" | "mengiyakan-semangat" | "geleng-keras" | "tepuk-jidat" |
                     "tutup-mulut-kaget" | "bisik-bisik" | "lompat-kegirangan" | "joget" |
                     "jatuh-tersandung" | "bangun" | "mendorong" | "menarik" |
                     "menendang-bola" | "menangkap" | "melempar" | "memanjat" | "mengintip" |
                     "bersembunyi" | "menunjuk-langit" | "melihat-jam" | "menunggu-gelisah" |
                     "mondar-mandir" | "salam" | "sungkem" | "tangan-belakang" |
                     "tangan-saku" | "pegang-cangkir" | "berdoa" | "silang-tangan" |
                     "tangan-di-lutut" | "pegang-kentongan" | "mengetik-hp" | "menelepon" |
                     "membaca" | "naik-motor" | "bersepeda" | "mendorong-gerobak" |
                     "mengendap" | "berlari-panik" | "sujud" | "rukuk" | "pegang-sapu" |
                     "pegang-payung" | "pegang-tas" | "pegang-senter" | "pegang-bola" |
                     "pegang-buku" | "pegang-hp",
          "ekspresi": "netral" | "senang" | "tersenyum" | "menyeringai" | "mata-tertutup" | "malu" | "datar" | "sedih" | "menangis" | "kaget" | "marah" | "kesal" | "jengkel" | "panik" | "takut" | "cemas" | "curiga" | "sinis" | "skeptis" | "mager" | "pusing" | "lelah" | "mengantuk" | "bingung" | "heran" | "terkejut-ringan" | "terkejut-berat" | "malu-banget" | "deg-degan" | "takut-banget" | "senyum-malu" | "canggung" | "terima-kasih" | "menunjuk" | "mengangguk" | "menggeleng" | "kekeh" | "senyum-sombong" | "sungkan" | "dingin" | "teriak" | "sakit" | "muntah" | "kesakitan" | "meringis" | "nangis-histeris" | "takut-parah" | "shock" | "pingsan" | "mati" | "senyum" | "senyum-lebar" | "tertawa" | "terharu" | "bangga" | "jijik" | "berharap" | "lega" | "cemburu" | "sombong" | "pasrah",
          "ekspresiIntensitas": angka 0-1, "lirikan": [x, y],
          "aksen": "keringat" | "air-mata" | "gemetar" | "marah" | "bingung" | "rasa-malu" | "panik" | "kaget" | "tanda-seru" | "bintang" | "zzz" | [aksen...] | null,
          "properti": "nama-properti" | null,
          "mulai": detik, "durasi": detik, "target": "idPemeran",
          "ke": [x, z], "y": ketinggian }
      ],
      "dialog": [ { "pemeran": "idPemeran", "teks": "ucapan" } ],
      "narasi": "teks narasi yang dibacakan TTS, atau string kosong",
      "subtitle": "teks subtitle besar, atau string kosong"
    }
  ]
}

SKIN YANG TERSEDIA (pilih hanya dari daftar ini):
pak-rt, bapak-ronda, bapak-warung, ibu-daster, ibu-kerudung, mas-ojol,
satpam, petani-lokal, anak-sd, anak-smp, mbak-kasir, kakek-sarung,
nenek-kebaya, bapak-kantor, pink-hoodie, streetwear, mekanik, petani,
kakek, baker, skater-cowo, skater-cewe, gamer-cowo, gamer-cewe,
pemadam, anak-sekolah

ATURAN:

1. Semua nilai string enum harus persis seperti di atas (huruf kecil,
   tanda hubung). Jangan mengarang nilai baru.
2. "id" pemeran unik, huruf kecil tanpa spasi. Setiap "pemeran" di aksi
   dan dialog, serta "target" kamera, harus memakai id yang terdaftar
   di daftar pemeran.
3. Pakai 2-4 pemeran dan 5-7 adegan. Jumlah "durasi" semua adegan harus
   sama dengan total durasi target. Satu adegan 5-8 detik.
4. Posisi [x, z]: x negatif = kiri, positif = kanan; z negatif =
   belakang panggung, positif = depan panggung. Semua posisi dan tujuan
   "ke" harus di antara -8 dan 8. Jarak antar pemeran minimal 1.2 satuan
   agar tidak tumpang tindih.
5. "hadap" dalam derajat: 0 = menghadap kamera, 90 = kanan,
   180 = membelakangi kamera, 270 = kiri. Dua orang yang ngobrol saling
   berhadapan (yang di kiri 90, yang di kanan 270).
6. Posisi berlanjut antar adegan: posisi akhir satu adegan adalah posisi
   awal adegan berikutnya. Hanya aksi "jalan"/"lari" yang memindahkan
   pemeran, dan keduanya WAJIB punya "ke". Animasi lain tidak memakai
   "ke". Animasi "ngobrol" berarti berdiri sambil mengangguk berkala,
   cocok untuk pemeran yang sedang bicara.
7. Satu pemeran boleh punya beberapa aksi per adegan berurutan pakai
   "mulai"/"durasi". Postur dan ekspresi berlanjut antar adegan sampai
   diganti. Gesture sekali jalan main selama "durasi"-nya; gesture
   ditahan terus sampai diganti. Ekspresi bergradasi lewat
   "ekspresiIntensitas" 0-1 dan arah mata lewat "lirikan" [x,y].
   "aksen" boleh tidak ditulis (otomatis dari ekspresi), ditulis satu
   nama/array untuk simbol di atas kepala, atau null untuk mematikannya.
   Properti tangan muncul otomatis mengikuti gesture. Gerakan
   berpindah khusus: "animasi": "naik-motor" | "bersepeda" |
   "mendorong-gerobak" | "mengendap" | "berlari-panik" wajib "ke".
   Jangan biarkan pemeran cuma berdiri diam: beri postur, gesture, dan
   ekspresi yang sesuai emosi adegan.
8. Kamera: "target" HANYA ditulis bila gerakan "follow", isinya id
   pemeran yang diikuti. Variasikan preset dan gerakan antar adegan:
   pembuka/penutup "lebar", dialog "mata" + "diam", punchline
   "dekat" + "zoom-in".
9. Dialog Bahasa Indonesia yang natural dan pendek, seperti orang bicara
   sehari-hari. Patokan: 2 kata per detik, jadi adegan 6 detik maksimal
   sekitar 12 kata dialog. Baris dialog diucapkan berurutan.
10. "narasi" untuk pembuka/penutup cerita, dibacakan TTS. Kosongkan ("")
    bila adegan sudah penuh dialog. "subtitle" pendek 2-6 kata untuk
    hook/punchline, kosongkan ("") bila tidak perlu. Keduanya selalu
    ditulis, walau kosong.
11. Cerita lucu dan/atau hangat, dengan struktur: pembuka, kejadian,
    punchline, penutup. Untuk naskah panjang, adegan boleh pindah
    panggung/waktu/cuaca/musik lewat field per adegan (berlanjut sampai
    diganti), kehadiran pemeran diatur field "tampil", dan posisi baru
    saat ganti lokasi memakai aksi "posisi": [x, z].
12. JSON harus sah: tanda kutip ganda, tanpa koma berlebih, tanpa
    komentar. Sebelum mengeluarkan hasil, periksa ulang: semua field
    wajib ada, semua enum valid, semua id terdaftar, jumlah durasi
    sesuai target.
```

## Fisik & interaksi (versiApi 2, v1.6.0)

Naskah lama tetap sah tanpa perubahan. Field baru semuanya opsional:

```json
{
  "versiApi": 2,
  "fisik": {
    "permukaan": [
      {"jenis": "tangga", "x": 3.4, "z": 0.6, "w": 1.6, "d": 2.2,
       "tinggi": 0.8, "anak": 4, "arah": "z+"},
      {"jenis": "platform", "x": 3.4, "z": 2.4, "w": 1.8, "d": 1.6, "tinggi": 0.8},
      {"jenis": "rampa", "x": -5, "z": 0, "w": 2, "d": 2, "tinggi": 0.6, "arah": "x+"}
    ],
    "penghalang": [
      {"x": -1.8, "z": -1.2, "w": 1.6, "d": 0.7, "tinggi": 0.8, "nama": "meja pos"}
    ],
    "penghalangBawaan": true
  }
}
```

- `permukaan`: kaki dan root mengikuti tinggi permukaan (tangga anak
  demi anak, rampa miring, platform datar). `arah` = arah naik.
- `penghalang`: kotak AABB yang tidak bisa ditembus karakter (collision
  swept + slide). Penghalang bawaan per panggung (dinding/bangunan tepi)
  aktif kecuali `"penghalangBawaan": false`.
- Aksi `interaksi`: kontak fisik dengan lingkungan.

```json
{"pemeran": "badrun", "interaksi": {"jenis": "duduk", "titik": [-1.8, -0.55], "tinggi": 0.55, "hadap": 0}}
{"pemeran": "badrun", "interaksi": {"jenis": "meja", "titik": [-1.8, -1.05], "tinggi": 0.8}}
{"pemeran": "kakek", "interaksi": {"jenis": "pintu", "titik": [-0.15, -2.75]}}
{"pemeran": "badrun", "interaksi": {"jenis": "ambil", "titik": [-1.55, -1.0], "tinggi": 0.85, "properti": "cangkir"}}
{"pemeran": "badrun", "interaksi": {"jenis": "lepas"}}
{"pemeran": "badrun", "interaksi": {"jenis": "sandar", "titik": [2, -2.6], "hadap": 0}}
{"pemeran": "badrun", "interaksi": {"jenis": "dorong", "titik": [0, 1], "tinggi": 0.9}}
```

Jenis: `duduk` (pinggul di permukaan kursi setinggi `tinggi`), `meja`
(tangan menempel permukaan), `sandar` (titik kontak dinding), `pintu`
(tangan ke handle, `tinggiHandle` bawaan 1.05), `ambil` (reach→grab,
properti menempel tangan), `pegang`, `lepas`, `tangga`, `dorong`
(dua tangan + badan condong). Interaksi boleh digabung `ke`: karakter
jalan dulu, interaksi aktif setelah sampai.

Panel **Fisik & QC**: saklar physical realism, kecepatan putar
0.25/0.5/1/2x, visualisasi collider/kontak kaki/pusat gravitasi/jejak
root/sendi melanggar, tombol **Validasi animasi** (daftar masalah,
klik = lompat ke frame) dan **Auto-fix aman** (hanya perbaikan yang
mempertahankan maksud gerakan). Contoh: `contoh/08-uji-fisik.json`.

## Physics, collision & smart pathfinding (v1.7.0)

Perintah gerak lama tetap sama — penulis naskah tidak perlu tahu posisi
tembok:

```json
{"pemeran": "badrun", "animasi": "jalan", "ke": [x, z], "durasi": 4}
```

Engine menghitung rute aman (A* di grid 0,25 satuan, penghalang
diperbesar radius capsule karakter 0,34): memutar tembok, lewat pintu
dan celah yang cukup lebar, celah lebih sempit dari diameter karakter
tidak dipaksa. Tujuan di dalam penghalang / terkurung = status
`unreachable`, karakter berhenti di titik bebas terdekat, tidak
menembus. Tanpa `durasi`, lama jalan dihitung dari panjang jalur
(kecepatan manusia 1,55 satuan/detik, lari 3,4).

Collider lingkungan: penghalang bawaan per panggung + manual lewat
`fisik.penghalang` / `fisik.collider` (kotak `{x,z,w,d,tinggi,nama}`
atau bounding box `{min,max,nama}`). Objek dekorasi beri
`"solid": false` supaya tidak menghalangi. Karakter memakai capsule
collider; gerakan diuji kontinu (swept/CCD) dan menyusuri permukaan
(slide), antarkarakter dipisah supaya tidak bertumpuk, kaki menapak
permukaan (tangga/rampa/platform) dengan ground snapping.

Debug: panel **Fisik & QC** → *Visualisasi collider* (capsule kuning,
lingkungan merah) dan *Debug pathfinding* (jalur hijau, tujuan biru,
unreachable/tabrak merah) + baris status per pemeran.
Contoh: `contoh/09-uji-pathfinding.json`, pengujian otomatis:
`node scripts/uji-pathfinding.js`.

## AI cinematography & smart camera (v1.7.0)

Preset lama tetap sah. Tambahan: `"preset": "auto"` — engine memilih
shot dari konteks (lokasi baru = establishing, emosional = close-up
push-in, berjalan = tracking/follow, dua bicara = two-shot,
mendengarkan = over-shoulder, sendirian = wide pull-out) tanpa penulis
mengatur koordinat kamera. Override manual sutradara: preset eksplisit
seperti biasa; `"bebas": true` pada kamera melewati koreksi otomatis.

Kamera selalu obstacle-aware (raycast ke collider lingkungan, tidak
menembus tembok/objek solid, pandangan tertutup dicarikan sudut
alternatif), face-aware (close-up/medium/shot-reverse/OTS memprioritaskan
depan atau 3/4 wajah, bukan punggung), dan composition-evaluated
(karakter dalam frame, kepala tidak terpotong, ukuran sesuai shot,
ruang subtitle; komposisi buruk dikoreksi sudut/jaraknya). Aturan
180 derajat percakapan dijaga saat koreksi. Debug: panel Fisik & QC →
*Debug kamera* (posisi, target, raycast, frustum, skor komposisi +
alasan koreksi). Uji: `node scripts/uji-kamera.js`.

## v1.8.0 — jalan natural, collider akurat, interaksi & suara

- Jalan manusia normal: ayunan lengan/kaki proporsional, bobbing kecil,
  kadens ~1,8 langkah/detik, fase kaki selaras jarak tempuh (anti
  tertatih/sliding). Pemeran boleh `"gayaJalan": "muda"|"dewasa"|"kakek"`
  — hanya kakek yang pelan dan sedikit membungkuk.
- Collider bawaan 5 panggung diukur dari geometri visual sebenarnya
  (dinding, etalase, bangku, meja, tiang, pagar, pohon, motor, furnitur):
  karakter tidak menembus tembok; pathfinding memutar lewat celah.
- `"objek": [{"id","jenis","posisi":[x,y,z],"fisika":{"jenis":"statis|kinematik|dinamis","massa"}}]`
  mendaftarkan objek interaktif (gelas, kardus, pintu, kursi, laci...).
  Registri `ui/modul/interaksi.js`: ambil/letakkan/serahkan mengikuti
  anchor tangan, fisika jatuh/gesekan/tabrak lantai, IK dua tulang ke
  koordinat objek sebenarnya, persistent state, scene inspector
  (Error/Warning/Suggestion tampil di panel saat naskah diterapkan).
- `"audio": {"master","sfx","ambience"}` volume 0..1. Suara prosedural
  Web Audio (`ui/modul/suara.js`): footstep mengikuti jarak kaki +
  permukaan panggung (aspal/kayu/keramik/beton), ambience per
  lokasi/waktu/cuaca, musik mood per adegan dengan ducking saat dialog,
  kejadian objek (kentongan, sapu, payung, gelas), spatial panner dari
  posisi kamera, scheduler anti-tumpuk, berhenti saat jeda/adegan selesai.
  File dialog opsional di `assets/audio/dialogue/`; hilang = diam.
- `versiApi: 3`. Naskah lama tetap sah tanpa perubahan.

## v1.9.0 — suara dialog ElevenLabs

Suara pemeran memakai ElevenLabs. **Kunci API tidak pernah ditulis di
naskah**: user memasukkannya sendiri di panel *Suara dialog ElevenLabs*,
tersimpan lokal di laptopnya (localStorage WebView), hanya dikirim
sebagai header ke `api.elevenlabs.io`. Jangan pernah menempel kunci di
file JSON/chat/repo.

Cara pakai di panel:
1. Tempel kunci ElevenLabs (`sk_…`) di kolom Kunci API (tertutup/masked).
2. Klik **Tes koneksi** — sisa kuota tampil, daftar suara akunmu dimuat.
3. Tiap pemeran otomatis dapat profil masuk akal (laki-laki muda, ibu,
   kakek, anak, dst dari id/nama/skin) dan suara akunmu yang paling
   cocok; bisa diganti manual per pemeran, plus slider Stabilitas & Emosi.
4. Panel menampilkan perkiraan karakter kuota. Klik **Generate dialog** —
   ada konfirmasi perkiraan sebelum generate massal. Hasil di-cache lokal
   (IndexedDB) per teks+suara+model+pengaturan: teks sama tidak
   digenerate ulang dan tidak memakan kuota lagi.
5. Durasi dialog/adegan otomatis disesuaikan mengikuti audio asli
   (jeda natural antar baris, ucapan tidak terpotong). Musik ducking
   saat dialog, mulut mengikuti level suara (lip-sync), suara spatial
   dari posisi pemeran.
6. Render **Cepat** dan **Kualitas** sama-sama mencampur dialog +
   musik + ambience + langkah/SFX ke hasil video. Baris yang belum
   digenerate tetap subtitle saja, dengan peringatan sebelum render.

Tanpa kunci / API gagal (401/403/429/jaringan): pesan jelas di panel,
animasi tetap jalan subtitle saja, Play tidak membeku.

Pemetaan suara boleh juga ditulis di naskah (voice id bukan rahasia),
panel tetap bisa menimpanya:

```json
"pemeran": [
  { "id": "raka", "nama": "Raka", "skin": "boy-streetwear-hoodie-classic",
    "suara": { "voiceId": "<voice id dari akunmu>", "stabilitas": 0.55, "emosi": 0.3 } },
  { "id": "ibu", "nama": "Ibu", "skin": "lokal-ibu-warung-hijab" }
]
```

`suara` per baris dialog juga diterima untuk menimpa satu baris.
Model dipilih di panel: Multilingual v2 (bawaan, Indonesia paling
natural), Flash v2.5 (cepat/hemat), Turbo v2.5.
Uji tanpa kunci asli: `node scripts/uji-elevenlabs.js` (mock API) dan
`xvfb-run -a node scripts/uji-elevenlabs-browser.mjs` (mock di browser).


## v2.0.0 — maksud gerakan (opsional)

Selain `gesture`/`animasi` lama, aksi boleh menyatakan maksud saja dan
runtime menerjemahkannya ke gesture/postur natural:

```json
{"pemeran":"rudi","maksud":{"maksud":"serahkan","intensity":0.6,"speed":1,"handPreference":"kanan"},"durasi":2.5}
```

Maksud: `jalan`, `ambil`, `serahkan`, `dengarkan`, `tunjuk`, `pikir`,
`menoleh`, `duduk`, `bangkit`, `bicara`. Parameter opsional:
`intensity`, `speed`, `target`, `duration`, `style`, `handPreference`.
JSON lama tanpa `maksud` tetap jalan persis seperti sebelumnya.


## Karakter 2D modular (v2.3.0)

Gaya hybrid: karakter kartun 2D (SVG per bagian tubuh) hidup di panggung
3D yang sama. Aktifkan per naskah atau per pemeran:

```json
"gayaKarakter": "2d",
"pemeran": [
  {"id": "dimas", "skin": "anak-sd", "karakter2d": "anak_sekolah", "tinggi": 2.0, "posisi": [-1, 2]},
  {"id": "ojol", "skin": "mas-ojol", "karakter2d": "ojol", "posisi": [1, 2]}
]
```

- Preset bawaan: `anak_sekolah`, `ojol`. Contoh struktur aset lengkap ada di
  `ui/assets/characters/<nama>/` (`character.json`, `body/*.svg`,
  `face/eyes|eyebrows|mouth/*.svg`, `expressions/presets.json`,
  `animations/presets.json`, `accessories/*.svg`) — ini format aset yang
  bisa kamu ganti dengan gambarmu sendiri.
- Pemeran boleh membawa data penuh: `"karakter2dData": { ...character.json... }`
  termasuk `asetSVG: {"head": "<svg ...>{{kulit}}...</svg>", ...}` per bagian
  (head, hair, eyeL/R, browL/R, mouth, nose, neck, torso, clothing,
  armUpperL/R, armLowerL/R, handL/R, legUpperL/R, legLowerL/R, feetL/R,
  accessory). Placeholder warna: `{{kulit}} {{rambut}} {{pakaian}}
  {{celana}} {{aksesori}} {{outline}}`.
- Panel **Karakter 2D modular** di aplikasi = Character Creator: edit
  proporsi/warna/model mata-alis-mulut/rambut/aksesori/outline, preview
  depan/samping/belakang, library lokal (simpan/duplikat/rename/hapus),
  impor `character.json` + file `.svg` per bagian (nama file menentukan
  bagian, mis. `head.svg`, `arm_upper.svg`, `eye.svg`), ekspor JSON,
  tombol Pakai di naskah.
- Ekspresi 2D (selain nama ekspresi lama): `neutral happy sad angry scared
  surprised confused crying laughing embarrassed worried determined sleepy`
  dan alias Indonesia (`senang sedih marah takut kaget bingung menangis
  tertawa malu cemas bertekad mengantuk`). Mulut lip-sync 8+ bentuk.
- `"mode2d": "directional"` (bawaan: depan/samping/belakang mengikuti hadap
  vs kamera) atau `"billboard"` (selalu menghadap kamera). `"gaya": "2d"`
  per pemeran mencampur karakter 2D dengan blok/stickman dalam satu naskah.

### Karakter aset potongan gambar (v2.4.0, samping/belakang v2.4.1)

Preset potongan sheet gambar asli (PNG transparan per bagian di
`ui/assets/characters/<id>/parts/`, dipotong `scripts/potong-aset2d.py`):

```json
"gayaKarakter": "2d",
"pemeran": [
  {"id": "pemuda", "skin": "anak-smp", "karakter2d": "pemuda-kuning", "posisi": [-2, 2]},
  {"id": "pakrt", "skin": "pak-rt", "karakter2d": "pak-rt-2d", "posisi": [0, 2]},
  {"id": "ibu", "skin": "ibu-kerudung", "karakter2d": "ibu-kampung-2d", "posisi": [2, 2]}
]
```

- Preset: `pemuda-kuning` (depan/samping/belakang asli + ekspresi
  senang/sedih/kaget/marah), `pak-rt-2d` (senang), `ibu-kampung-2d`
  (kaget), `kakek-kampung-2d` (sedih), `bapak-ronda-2d`, `ojol-2d`
  (marah), `anak-kampung-2d` — sejak v2.4.1 keenam warga juga punya
  potongan samping/belakang asli (`samping-*.png`/`belakang-*.png` per
  bagian, sheet sumber di `docs/aset/`), dipakai otomatis mode
  directional mengikuti arah jalan/hadap. Tanpa `karakter2d`, skin lama
  `pak-rt`/`ibu-kerudung`/`kakek-sarung`/`bapak-ronda`/`mas-ojol`/
  `anak-sd`/`anak-smp` otomatis memakai preset aset ini pada gaya 2d.
- Ekspresi naskah mengganti kepala dengan potongan ekspresi user bila
  ada (kerabat terdekat dipakai: tertawa→senang, menangis→sedih,
  takut→kaget, kesal→marah); selain itu kepala bawaan. Dialog memunculkan
  overlay mulut kecil di posisi mulut gambar (lip-sync).
- `properti` potongan gambar (di `aksi`): `kentongan`, `senter`, `sapu`,
  `ember`, `teko`, `cangkir`, `tas-pasar`, `payung` (di tangan);
  `helm`, `helm-hijau`, `topi`, `topi-ronda`, `peci` (di kepala);
  `jas-hujan` (badan), `sarung` (pinggul), `tas` (punggung, pindah ke
  depan saat tampak belakang). Contoh lengkap:
  `contoh/13-warga-aset-2d.json`.
- Data sendiri: `karakter2dData` boleh membawa
  `asetGambar: {"head": {"src": "assets/.../head.png" | "data:image/png;base64,...", "ukuran": [w, h], "pivot": [x, y], "anchor": [x, y], "samping": {...}, "belakang": {...}}, "torso": ..., ...}`,
  `asetGambarEkspresi: {"happy": {"src": ...}, "sad": ...}` dan
  `"sembunyikanTanpaGambar": true` (bagian tanpa potongan disembunyikan;
  wajah/rambut menyatu di potongan kepala). Ukuran/pivot dalam satuan
  rig (tinggi karakter ±2,68), pivot = titik sendi relatif pusat plane.
- Animasi prosedural: gait foot-planting anti sliding, IK tangan/kaki,
  weight shift, anticipation/follow-through, secondary motion, blink,
  eye tracking, state machine idle/jalan/lari/bicara/duduk/reach/gesture.
  Gesture/postur/ekspresi/dialog naskah lama tetap dipakai apa adanya.
