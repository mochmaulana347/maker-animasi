// Langit gradien + awan kartun melayang pelan.
const THREE = globalThis.THREE;
function teksturAwan() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,.92)';
  for (const [x, y, r] of [[70, 84, 38], [118, 66, 48], [168, 80, 40], [205, 92, 28], [40, 94, 26]]) {
    g.beginPath(); g.arc(x, y, r, 0, 6.29); g.fill();
  }
  g.fillRect(34, 84, 190, 34);
  return new THREE.CanvasTexture(c);
}
export class Langit {
  constructor(scene, opsi = {}) {
    this.scene = scene;
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        uAtas: { value: new THREE.Color(opsi.atas ?? 0x3f8fd2) },
        uBawah: { value: new THREE.Color(opsi.bawah ?? 0xcfeaf7) },
      },
      vertexShader: `varying vec3 vPos; void main(){ vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vPos; uniform vec3 uAtas; uniform vec3 uBawah;
        void main(){ float h = clamp(normalize(vPos).y * 1.6 + .18, 0.0, 1.0);
          gl_FragColor = vec4(mix(uBawah, uAtas, pow(h, .8)), 1.0); }`,
    });
    this.kubah = new THREE.Mesh(new THREE.SphereGeometry(opsi.radius ?? 420, 24, 14), this.mat);
    this.kubah.frustumCulled = false;
    scene.add(this.kubah);
    this.awan = [];
    const tex = teksturAwan();
    const jumlah = opsi.awan ?? 14;
    for (let i = 0; i < jumlah; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex, transparent: true, opacity: .75 + Math.random() * .25, depthWrite: false, fog: false }));
      const sudut = Math.random() * 6.28, jarak = 180 + Math.random() * 190;
      s.position.set(Math.cos(sudut) * jarak, 55 + Math.random() * 55, Math.sin(sudut) * jarak);
      const skala = 55 + Math.random() * 70;
      s.scale.set(skala, skala * .42, 1);
      s.userData.kecepatan = .7 + Math.random() * 1.1;
      this.awan.push(s); scene.add(s);
    }
    this.tex = tex;
  }
  // Ganti warna langit (siang/sore/malam): langit.warna(0x2b3a67, 0xf2a65a)
  warna(atas, bawah) {
    this.mat.uniforms.uAtas.value.set(atas);
    this.mat.uniforms.uBawah.value.set(bawah);
  }
  update(dt) {
    for (const s of this.awan) {
      s.position.x += s.userData.kecepatan * dt;
      if (s.position.x > 380) s.position.x = -380;
    }
  }
  dispose() {
    this.scene.remove(this.kubah);
    this.kubah.geometry.dispose(); this.mat.dispose();
    for (const s of this.awan) { this.scene.remove(s); s.material.dispose(); }
    this.tex.dispose();
  }
}
export default Langit;
