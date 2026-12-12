/*
 * Aksen simbol di atas kepala (Zzz, ?, !, urat marah, bintang, gemetar,
 * keringat, air mata, rasa malu, panik, kaget) gaya piksel kotak.
 * Sprite selalu menghadap kamera dan mengikuti grup kepala karakter.
 */
(function (global) {
  'use strict';
  if (!global.THREE) throw new Error('Aksen butuh THREE dimuat lebih dulu');
  const THREE = global.THREE;
  const cache = new Map();

  function kotak(g, x, y, w, h, warna) {
    g.fillStyle = warna;
    g.fillRect(Math.round(x / 4) * 4, Math.round(y / 4) * 4,
      Math.max(4, Math.round(w / 4) * 4), Math.max(4, Math.round(h / 4) * 4));
  }
  function teksPiksel(g, teks, x, y, ukuran, warna, garis) {
    g.font = `900 ${ukuran}px Arial, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'miter';
    if (garis) { g.strokeStyle = garis; g.lineWidth = 9; g.strokeText(teks, x, y); }
    g.fillStyle = warna; g.fillText(teks, x, y);
  }
  function gambar(nama) {
    if (cache.has(nama)) return cache.get(nama);
    const kanvas = document.createElement('canvas');
    kanvas.width = kanvas.height = 128;
    const g = kanvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    if (nama === 'zzz') {
      teksPiksel(g, 'z', 38, 88, 42, '#4b5cc4', '#ffffff');
      teksPiksel(g, 'Z', 68, 62, 56, '#35479e', '#ffffff');
      teksPiksel(g, 'Z', 96, 34, 66, '#26357c', '#ffffff');
    } else if (nama === 'bingung') {
      teksPiksel(g, '?', 64, 64, 104, '#263238', '#ffffff');
    } else if (nama === 'tanda-seru') {
      teksPiksel(g, '!', 64, 64, 108, '#263238', '#ffffff');
    } else if (nama === 'panik') {
      teksPiksel(g, '!!', 64, 64, 96, '#7a241d', '#ffffff');
    } else if (nama === 'marah') {
      const warna = '#e53935';
      kotak(g, 56, 16, 16, 28, warna); kotak(g, 56, 84, 16, 28, warna);
      kotak(g, 16, 56, 28, 16, warna); kotak(g, 84, 56, 28, 16, warna);
      kotak(g, 36, 36, 16, 16, warna); kotak(g, 76, 36, 16, 16, warna);
      kotak(g, 36, 76, 16, 16, warna); kotak(g, 76, 76, 16, 16, warna);
      kotak(g, 56, 56, 16, 16, '#ff7043');
    } else if (nama === 'bintang') {
      for (const [x, y, r, warna] of [[42, 70, 30, '#ffc107'],
        [86, 42, 22, '#ffd54f'], [92, 88, 16, '#ffb300']]) {
        kotak(g, x - 4, y - r, 8, r * 2, warna);
        kotak(g, x - r, y - 4, r * 2, 8, warna);
        kotak(g, x - 10, y - 10, 20, 20, '#fff3c4');
      }
    } else if (nama === 'gemetar') {
      g.fillStyle = '#455a64';
      for (const x of [30, 60, 90]) {
        for (let i = 0; i < 5; i++)
          kotak(g, x + (i % 2 ? 8 : -8), 16 + i * 18, 17, 19, '#37474f');
      }
    } else if (nama === 'keringat') {
      kotak(g, 56, 18, 16, 24, '#64b5f6');
      kotak(g, 44, 40, 40, 28, '#42a5f5');
      kotak(g, 36, 66, 56, 34, '#2196f3');
      kotak(g, 48, 72, 12, 18, '#bbdefb');
    } else if (nama === 'air-mata') {
      kotak(g, 38, 20, 18, 76, '#42a5f5');
      kotak(g, 74, 20, 18, 88, '#2196f3');
      kotak(g, 42, 28, 6, 42, '#bbdefb');
      kotak(g, 78, 28, 6, 52, '#bbdefb');
    } else if (nama === 'rasa-malu') {
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++)
          kotak(g, 24 + i * 18 + j * 5, 76 - j * 12, 14, 8, '#f48fb1');
    } else if (nama === 'kaget') {
      kotak(g, 66, 12, 24, 38, '#fdd835'); kotak(g, 48, 44, 42, 18, '#fdd835');
      kotak(g, 42, 60, 24, 42, '#fbc02d');
    }
    const tekstur = new THREE.CanvasTexture(kanvas);
    tekstur.magFilter = THREE.NearestFilter;
    tekstur.minFilter = THREE.LinearMipmapLinearFilter;
    tekstur.encoding = THREE.sRGBEncoding;
    cache.set(nama, tekstur);
    return tekstur;
  }

  class AksenKepala {
    constructor(skala) {
      this.grup = new THREE.Group();
      this.skala = skala || 0.52;
      this.sprite = [];
      this.nama = [];
    }
    set(daftar) {
      const nama = [...new Set(daftar || [])];
      if (nama.join('|') === this.nama.join('|')) return;
      this.nama = nama;
      for (const s of this.sprite) this.grup.remove(s);
      this.sprite = nama.map((n, i) => {
        const bahan = new THREE.SpriteMaterial({
          map: gambar(n), transparent: true, depthTest: false, depthWrite: false,
        });
        const s = new THREE.Sprite(bahan);
        const geser = (i - (nama.length - 1) / 2) * this.skala * 0.72;
        s.position.set(geser, Math.abs(geser) * 0.18, 0.08);
        s.scale.set(this.skala, this.skala, 1);
        s.renderOrder = 20;
        s.userData.fase = i * 1.7;
        this.grup.add(s);
        return s;
      });
    }
    update(t) {
      for (const s of this.sprite) {
        const denyut = 1 + Math.sin(t * 4.2 + s.userData.fase) * 0.07;
        s.scale.set(this.skala * denyut, this.skala * denyut, 1);
        s.position.y = Math.abs(s.position.x) * 0.18 +
          Math.sin(t * 2.6 + s.userData.fase) * 0.035;
        s.material.rotation = Math.sin(t * 2.2 + s.userData.fase) * 0.06;
      }
    }
  }

  global.Aksen = { buat: skala => new AksenKepala(skala), AksenKepala };
})(typeof window !== 'undefined' ? window : globalThis);
