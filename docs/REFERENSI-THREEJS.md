# Referensi contoh resmi Three.js (https://threejs.dev/examples/)

Dipakai sebagai pola, bukan ditambah sebagai library. Bundle tetap
offline (three.min.js lokal), tanpa addon berat, aman untuk T480.

## Dipakai polanya

| Contoh resmi | Pola | Penerapan di Maker |
| --- | --- | --- |
| `webgl_animation_skinning_blending` | crossfade berbobot antar state animasi | `Gesture.blendPose` + `buatPencampurGerak` (pegas teredam per kelompok sendi), transisi pose tanpa patah |
| `webgl_animation_skinning_additive_blending` | lapisan aditif di atas pose dasar | `Gesture.lapisanGerak`: base/root/body/arm/hand/head/eye/secondary terkoordinasi, gesture tidak mengubah seluruh tubuh |
| `webgl_animation_skinning_morph` | ekspresi wajah independen dari badan | wajah piksel dinamis di tekstur skin + lip-sync audio, terpisah dari gesture badan |
| `webgl_animation_skinning_ik` (CCDIKSolver) | IK iteratif mengejar target dengan batas sendi | `Gesture.ikTanganNatural` (2 tulang + elbow pole + wrist) dan `Gesture.ccdIkTangan` (penyempurnaan CCD iteratif terbatas) |
| `webgl_postprocessing_dof` / `dof2` (BokehPass) | focus/aperture/maxblur, CoC dari kedalaman | shader post Maker: `fokusJarak` dari target kamera/rack focus, `dofKuat` sebagai aperture, blur dijepit maxblur agar tidak berlebihan |
| `webaudio_orientation` / `webaudio_sandbox` | listener + sumber posisional | `suara.js`: AudioListener mengikuti kamera, PannerNode per dialog/SFX, ducking musik |
| `webgl_shadowmap` / `shadowmap_performance` | ukuran shadow map = tukar kualitas/performa | preset Kualitas Visual/Performa mengatur bayangan 0/1024/2048/4096 |
| `webgl_instancing_scatter` / `instancing_performance` | InstancedMesh untuk objek berulang | kota-luas: marka jalan, padi, bantalan rel, bunga, batu, tambalan tanah |
| `webgl_camera_cinematic` | kamera sinematik terarah | Camera director: shot auto, prioritas wajah, hindari penghalang, gerakan bermotivasi |
| `physics_ammo_*` / `physics_rapier_instancing` | langkah fisika terpisah dari render, collider sederhana | pola saja: capsule + AABB + swept/CCD + A* di `fisik.js`, deterministik untuk seek/render |

## Sengaja tidak dipakai

- **Ammo/Rapier/Jolt (WASM)**: berat untuk T480 dan tidak deterministik
  seek; capsule+A* cukup untuk kampung.
- **GLTFLoader/model skinning**: karakter Maker block-style prosedural
  offline; loader menambah aset/ukuran tanpa kebutuhan.
- **EffectComposer/BokehPass addon**: shader post tunggal Maker lebih
  ringan (satu pass: DOF+grading+grain+vignette) daripada rantai pass.
- **OrbitControls sebagai kamera utama**: kamera film terarah naskah;
  kontrol bebas hanya lewat `kamera.bebas` di naskah.
- **WebGPU/TSL**: WebView2 T480 lebih aman di WebGL.
