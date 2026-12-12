// Salju jatuh melayang mengikuti kamera.
const THREE = globalThis.THREE;
export class Salju {
  constructor(scene, opsi = {}) {
    this.scene = scene;
    this.jumlah = opsi.jumlah ?? 1200;
    this.area = opsi.area ?? 70;
    this.tinggi = opsi.tinggi ?? 30;
    const n = this.jumlah, a = this.area;
    this.pos = new Float32Array(n * 3);
    this.keping = [];
    for (let i = 0; i < n; i++) this.keping.push({
      x: (Math.random() - .5) * a, y: Math.random() * this.tinggi,
      z: (Math.random() - .5) * a, fase: Math.random() * 6.28,
      v: .9 + Math.random() * 1.3 });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.titik = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xffffff, size: .22, transparent: true, opacity: .9, depthWrite: false }));
    this.titik.frustumCulled = false;
    scene.add(this.titik);
    this.pusat = new THREE.Vector3();
    this.waktu = 0;
  }
  update(dt, kamera) {
    this.waktu += dt;
    if (kamera) this.pusat.set(kamera.position.x, 0, kamera.position.z);
    const a = this.area;
    for (let i = 0; i < this.jumlah; i++) {
      const k = this.keping[i];
      k.y -= k.v * dt;
      if (k.y < 0) { k.y = this.tinggi; k.x = (Math.random() - .5) * a; k.z = (Math.random() - .5) * a; }
      const o = i * 3;
      this.pos[o] = this.pusat.x + k.x + Math.sin(this.waktu * 1.3 + k.fase) * .8;
      this.pos[o + 1] = k.y;
      this.pos[o + 2] = this.pusat.z + k.z + Math.cos(this.waktu * 1.1 + k.fase) * .8;
    }
    this.titik.geometry.attributes.position.needsUpdate = true;
  }
  dispose() {
    this.scene.remove(this.titik);
    this.titik.geometry.dispose(); this.titik.material.dispose();
  }
}
export default Salju;
