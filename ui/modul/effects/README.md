# Efek Kota (ES module, three.js)

Modul efek ringan untuk Kota Luas, game avatar, dan animasi cerita.
Terinspirasi daftar efek Tyrbo (CC0) di https://tyrbo.ai/free-threejs-assets —
unduhan Tyrbo sendiri berada di balik sign-in, jadi modul di sini ditulis
sendiri untuk proyek ini (bebas dipakai/diubah, setara CC0) dengan API yang sama
gaya pakainya: buat dengan scene, panggil `update(dt)` tiap frame, `dispose()`
saat selesai.

THREE diambil dari `globalThis.THREE` (three.min.js lokal r128 dimuat lebih
dulu sebagai script biasa), jadi modul bisa di-`import` dari `<script type="module">`
tanpa import map.

```html
<script src="/three.min.js"></script>
<script type="module">
import { Hujan } from './effects/hujan.js';
const hujan = new Hujan(scene, { jumlah: 1500, area: 60 });
// di render loop: hujan.update(dt);
</script>
```

| File | Efek | Opsi utama |
| --- | --- | --- |
| `hujan.js` | Hujan miring + cipratan cincin di tanah | `jumlah`, `area`, `kecepatan`, `angin` |
| `api.js` | Api unggun/obor: lidah api + bara + cahaya berkedip | `posisi`, `skala`, `cahaya` |
| `air.js` | Air bergelombang bergaya kartun | `lebar`, `panjang`, `warna`, `posisi` |
| `langit.js` | Langit gradien + awan melayang | `atas`, `bawah`, `awan` |
| `salju.js` | Salju jatuh melayang | `jumlah`, `area` |
| `asap.js` | Asap mengepul naik dan memudar | `posisi`, `skala`, `warna` |

Semua efek: satu-dua draw call, tanpa alokasi per frame, aman untuk HP.
