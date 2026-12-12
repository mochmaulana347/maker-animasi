// Air bergelombang bergaya kartun (sungai / kolam / pantai).
const THREE = globalThis.THREE;
export class Air {
  constructor(scene, opsi = {}) {
    this.scene = scene;
    const lebar = opsi.lebar ?? 40, panjang = opsi.panjang ?? 40;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: {
        uWaktu: { value: 0 },
        uDalam: { value: new THREE.Color(opsi.warna ?? 0x1f7fa8) },
        uDangkal: { value: new THREE.Color(opsi.warnaDangkal ?? 0x63c7dd) },
        uBusa: { value: new THREE.Color(0xf4fbff) },
      },
      vertexShader: `
        varying vec2 vUv; varying float vGelombang;
        uniform float uWaktu;
        void main() {
          vUv = uv;
          vec3 p = position;
          float g = sin(p.x * .55 + uWaktu * 1.6) * .07 + cos(p.y * .45 + uWaktu * 1.25) * .07;
          p.z += g; vGelombang = g;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `
        varying vec2 vUv; varying float vGelombang;
        uniform float uWaktu; uniform vec3 uDalam; uniform vec3 uDangkal; uniform vec3 uBusa;
        void main() {
          float pita = sin((vUv.x + vUv.y) * 46.0 + uWaktu * 1.8) * .5 + .5;
          vec3 warna = mix(uDalam, uDangkal, clamp(vGelombang * 4.0 + .45, 0.0, 1.0));
          warna = mix(warna, uBusa, smoothstep(.86, .98, pita) * .55);
          gl_FragColor = vec4(warna, .88);
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(lebar, panjang, 48, 48), this.mat);
    this.mesh.rotation.x = -Math.PI / 2;
    if (opsi.posisi) this.mesh.position.copy(opsi.posisi);
    scene.add(this.mesh);
  }
  update(dt) { this.mat.uniforms.uWaktu.value += dt; }
  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose(); this.mat.dispose();
  }
}
export default Air;
