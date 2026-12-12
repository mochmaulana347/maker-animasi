# Paket Aset CC0 untuk Kota Luas

Bahan dari daftar https://tyrbo.ai/free-threejs-assets (semua CC0).
Model diambil dari sumber aslinya, bukan dari unduhan Tyrbo yang berada
di balik sign-in. Lisensi CC0 1.0: bebas dipakai, diubah, dan disebar
untuk proyek gratis maupun berbayar, tanpa wajib kredit.

| Paket | Pembuat | Isi | Sumber asli | Lisensi |
| --- | --- | --- | --- | --- |
| City Builder Bits 1.0 | Kay Lousberg (KayKit) | 41 model: bangunan, jalan, mobil, lampu, bangku | https://github.com/KayKit-Game-Assets/KayKit-City-Builder-Bits-1.0 (itch: https://kaylousberg.itch.io/city-builder-bits) | CC0 1.0 |
| Restaurant Bits 1.0 | Kay Lousberg (KayKit) | 144 model: dapur, makanan, meja warung | https://github.com/KayKit-Game-Assets/KayKit-Restaurant-Bits-1.0 (itch: https://kaylousberg.itch.io/kaykit-restaurant-bits) | CC0 1.0 |
| Furniture Bits 1.0 | Kay Lousberg (KayKit) | 53 model: sofa, meja, lemari, lampu | https://github.com/KayKit-Game-Assets/KayKit-Furniture-Bits-1.0 (itch: https://kaylousberg.itch.io/furniture-bits) | CC0 1.0 |
| Nature Kit 2.1 | Kenney | 329 model: pohon, batu, tanaman (subset ringan saja yang disimpan) | https://kenney.nl/assets/nature-kit | CC0 1.0 |

Model terpilih disimpan sebagai GLB mandiri di folder ini per paket
(`city/`, `restaurant/`, `furniture/`, `nature/`) dan didaftar di
`manifest.json` untuk halaman katalog `editor/aset.html`.

## Lokasi indoor

`editor/indoor.js` + `editor/indoor.html` (route `/editor/indoor`): set
"Rumah Kecil" untuk adegan dalam rumah — lantai kayu, dinding + dua jendela
bertirai, sofa/karpet/meja, rak buku, dapur kecil + meja makan, kasur di
sudut, lukisan, lampu gantung menyala, mode siang/sore/malam, dan titik
kamera adegan (lebar, sofa, jendela, dapur, kasur). Modelnya memakai paket
Furniture/Restaurant Bits di atas; ruangan dan lukisannya primitif three.js
+ kanvas prosedural. Bisa dibuka langsung per adegan, mis.
`indoor.html?kamera=dapur&waktu=malam`.

## Efek

Efek hujan, api, air, langit, salju, dan asap ada di `editor/effects/`
(modul ES three.js, ditulis sendiri untuk proyek ini karena unduhan efek
Tyrbo berada di balik sign-in; bebas dipakai setara CC0).

## Universal Animation Library (Quaternius) — dicatat, belum dipakai

253 animasi, CC0, https://quaternius.com (daftar Tyrbo:
https://tyrbo.ai/free-threejs-assets). Rig-nya rig humanoid Quaternius
sendiri dan **tidak cocok** dengan karakter Kenney Mini Characters yang
dipakai Kota Luas (nama tulang dan proporsi beda), jadi animasinya tidak
bisa langsung dipasang ke karakter kita. Kalau nanti mau memakainya,
pasangannya adalah karakter Quaternius sendiri, bukan Kenney. Tidak
dipaksa masuk paket ini.
