// Asap mengepul naik, membesar, lalu memudar (cerobong / api unggun).
const THREE = globalThis.THREE;
function teksturAsap() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,.85)');
  grad.addColorStop(.55, 'rgba(255,255,255,.38)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
export class Asap {
  constructor(scene, opsi = {}) {
    this.scene = scene;
    this.skala = opsi.skala ?? 1;
    this.grup = new THREE.Group();
    if (opsi.posisi) this.grup.position.copy(opsi.posisi);
    this.tex = teksturAsap();
    this.kepul = [];
    const jumlah = opsi.jumlah ?? 22;
    for (let i = 0; i < jumlah; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.tex, color: opsi.warna ?? 0xb9c2c9, transparent: true,
        opacity: 0, depthWrite: false }));
      s.userData = { t: i / jumlah, geser: (Math.random() - .5) * .5, putar: (Math.random() - .5) * .8 };
      this.kepul.push(s); this.grup.add(s);
    }
    scene.add(this.grup);
  }
  update(dt) {
    for (const s of this.kepul) {
      const u = s.userData;
      u.t += dt * .16;
      if (u.t > 1) { u.t = 0; u.geser = (Math.random() - .5) * .5; }
      const t = u.t, skala = this.skala * (.7 + t * 2.6);
      s.position.set(u.geser + t * 1.6 * this.skala, t * 5.2 * this.skala, u.geser * .6);
      s.scale.set(skala, skala, 1);
      s.material.rotation = u.putar * t * 3;
      s.material.opacity = .42 * Math.sin(Math.min(t * 3, 1) * Math.PI * .5) * (1 - t);
    }
  }
  dispose() {
    this.scene.remove(this.grup);
    for (const s of this.kepul) s.material.dispose();
    this.tex.dispose();
  }
}
export default Asap;
