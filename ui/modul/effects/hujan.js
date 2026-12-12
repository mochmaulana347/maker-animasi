// Hujan miring + cipratan cincin di tanah. Lihat README.md di folder ini.
const THREE = globalThis.THREE;
export class Hujan {
  constructor(scene, opsi = {}) {
    this.scene = scene;
    this.jumlah = opsi.jumlah ?? 1500;
    this.area = opsi.area ?? 60;
    this.kecepatan = opsi.kecepatan ?? 22;
    this.angin = opsi.angin ?? 4;
    this.tinggi = opsi.tinggi ?? 26;
    const n = this.jumlah, a = this.area;
    this.pos = new Float32Array(n * 6);
    this.tetes = [];
    for (let i = 0; i < n; i++) this.tetes.push({
      x: (Math.random() - .5) * a, y: Math.random() * this.tinggi,
      z: (Math.random() - .5) * a, v: .75 + Math.random() * .5 });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.garis = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
      color: 0xaecfe8, transparent: true, opacity: .55 }));
    this.garis.frustumCulled = false;
    scene.add(this.garis);
    // Cipratan: cincin kecil yang membesar lalu hilang, didaur ulang.
    this.ciprat = [];
    const cincinGeo = new THREE.RingGeometry(.06, .1, 10);
    for (let i = 0; i < 90; i++) {
      const m = new THREE.Mesh(cincinGeo, new THREE.MeshBasicMaterial({
        color: 0xcfe6f5, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.y = .03;
      m.userData.t = Math.random();
      this.ciprat.push(m); scene.add(m);
    }
    this.pusat = new THREE.Vector3();
  }
  update(dt, kamera) {
    if (kamera) this.pusat.set(kamera.position.x, 0, kamera.position.z);
    const n = this.jumlah, a = this.area, miring = this.angin / this.kecepatan;
    for (let i = 0; i < n; i++) {
      const t = this.tetes[i];
      t.y -= this.kecepatan * t.v * dt;
      t.x += this.angin * t.v * dt;
      if (t.y < 0) { t.y = this.tinggi; t.x = (Math.random() - .5) * a; t.z = (Math.random() - .5) * a; }
      if (t.x > a / 2) t.x -= a;
      const x = this.pusat.x + t.x, z = this.pusat.z + t.z, o = i * 6;
      this.pos[o] = x; this.pos[o + 1] = t.y; this.pos[o + 2] = z;
      this.pos[o + 3] = x - miring * .7; this.pos[o + 4] = t.y + .7; this.pos[o + 5] = z;
    }
    this.garis.geometry.attributes.position.needsUpdate = true;
    for (const m of this.ciprat) {
      m.userData.t += dt * 2.4;
      if (m.userData.t >= 1) {
        m.userData.t = 0;
        m.position.x = this.pusat.x + (Math.random() - .5) * a * .8;
        m.position.z = this.pusat.z + (Math.random() - .5) * a * .8;
      }
      const s = .5 + m.userData.t * 2.2;
      m.scale.set(s, s, s);
      m.material.opacity = .5 * (1 - m.userData.t);
    }
  }
  dispose() {
    this.scene.remove(this.garis);
    this.garis.geometry.dispose(); this.garis.material.dispose();
    for (const m of this.ciprat) { this.scene.remove(m); m.material.dispose(); }
    if (this.ciprat[0]) this.ciprat[0].geometry.dispose();
  }
}
export default Hujan;
