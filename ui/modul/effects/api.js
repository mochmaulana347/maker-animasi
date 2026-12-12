// Api unggun / obor: lidah api berdenyut + bara naik + cahaya berkedip.
const THREE = globalThis.THREE;
function teksturBara() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,240,200,1)');
  grad.addColorStop(.4, 'rgba(255,160,60,.9)');
  grad.addColorStop(1, 'rgba(255,80,20,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
export class Api {
  constructor(scene, opsi = {}) {
    this.scene = scene;
    this.skala = opsi.skala ?? 1;
    this.grup = new THREE.Group();
    if (opsi.posisi) this.grup.position.copy(opsi.posisi);
    // Lidah api: tiga kerucut tembus pandang yang berdenyut tak seirama.
    this.lidah = [];
    const warna = [0xff7a26, 0xffa63d, 0xffd23f];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(
        new THREE.ConeGeometry(.42 - i * .1, 1.25 - i * .22, 9),
        new THREE.MeshBasicMaterial({ color: warna[i], transparent: true,
          opacity: .75 - i * .12, depthWrite: false }));
      m.position.y = .55 - i * .05;
      m.userData.fase = i * 2.1;
      this.lidah.push(m); this.grup.add(m);
    }
    // Bara beterbangan.
    const n = 42;
    this.baraPos = new Float32Array(n * 3);
    this.bara = [];
    for (let i = 0; i < n; i++) this.bara.push({ t: Math.random(), r: Math.random() * .3, a: Math.random() * 6.28 });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.baraPos, 3));
    this.titik = new THREE.Points(geo, new THREE.PointsMaterial({
      size: .14, map: teksturBara(), transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending }));
    this.titik.frustumCulled = false;
    this.grup.add(this.titik);
    if (opsi.cahaya !== false) {
      this.lampu = new THREE.PointLight(0xff9a3d, 1.6, 14, 2);
      this.lampu.position.y = .9;
      this.grup.add(this.lampu);
    }
    this.grup.scale.setScalar(this.skala);
    this.waktu = Math.random() * 10;
    scene.add(this.grup);
  }
  update(dt) {
    this.waktu += dt;
    const t = this.waktu;
    for (const m of this.lidah) {
      const f = m.userData.fase;
      m.scale.set(1 + Math.sin(t * 11 + f) * .13, 1 + Math.sin(t * 13 + f * 1.7) * .2, 1 + Math.cos(t * 10 + f) * .13);
      m.rotation.z = Math.sin(t * 7 + f) * .09;
      m.rotation.y = t * (1.2 + f * .3);
    }
    for (let i = 0; i < this.bara.length; i++) {
      const b = this.bara[i];
      b.t += dt * .45; if (b.t > 1) { b.t = 0; b.r = Math.random() * .3; b.a = Math.random() * 6.28; }
      const o = i * 3;
      this.baraPos[o] = Math.cos(b.a + b.t * 3) * b.r * (1 - b.t * .5);
      this.baraPos[o + 1] = .5 + b.t * 2.1;
      this.baraPos[o + 2] = Math.sin(b.a + b.t * 3) * b.r * (1 - b.t * .5);
    }
    this.titik.geometry.attributes.position.needsUpdate = true;
    if (this.lampu) this.lampu.intensity = 1.55 + Math.sin(t * 12) * .18 + Math.sin(t * 29) * .12;
  }
  dispose() {
    this.scene.remove(this.grup);
    this.grup.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
  }
}
export default Api;
