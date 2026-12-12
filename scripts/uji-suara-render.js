// Uji suara kaya: ambience lokasi baru + cuaca, variasi musik per mood,
// anti-tumpuk, berhenti bersih. AudioContext palsu menghitung node yang
// dibuat/dihentikan, jadi lapisan benar-benar terverifikasi tanpa bunyi.
// Pakai: node scripts/uji-suara-render.js
const S = require('../ui/modul/suara.js');
let lulus = 0, gagal = 0;
const ok = (nama, syarat, info) => {
  console.log((syarat ? '  ok   ' : '  GAGAL') + nama + (info ? ' ' + info : ''));
  syarat ? lulus++ : gagal++;
};

function ctxPalsu() {
  const hitung = { gain: 0, osc: 0, src: 0, filter: 0, stop: 0, start: 0 };
  const param = v => ({ value: v || 0, setValueAtTime() {}, linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  const node = ekstra => Object.assign({ connect() {}, disconnect() {} }, ekstra || {});
  const ctx = {
    currentTime: 0, sampleRate: 44100, state: 'running', destination: node(),
    listener: { positionX: param(), positionY: param(), positionZ: param(),
      forwardX: param(), forwardY: param(), forwardZ: param(),
      upX: param(), upY: param(), upZ: param() },
    createGain: () => { hitung.gain++; return node({ gain: param(1) }); },
    createOscillator: () => { hitung.osc++; return node({ type: 'sine',
      frequency: param(440), start() { hitung.start++; }, stop() { hitung.stop++; } }); },
    createBufferSource: () => { hitung.src++; return node({ buffer: null, loop: false,
      playbackRate: param(1), start() { hitung.start++; }, stop() { hitung.stop++; } }); },
    createBiquadFilter: () => { hitung.filter++; return node({ type: 'lowpass',
      frequency: param(800), Q: param(1) }); },
    createAnalyser: () => node({ fftSize: 512, getByteTimeDomainData() {} }),
    createPanner: () => node({ positionX: param(), positionY: param(), positionZ: param() }),
    createBuffer: (ch, n) => ({ getChannelData: () => new Float32Array(n) }),
    resume: () => Promise.resolve(),
  };
  return { ctx, hitung };
}
const benih = () => { let x = 42; return () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648; };

// semua lokasi ambience membuat lapisan (node derau/nada kontinu)
for (const lokasi of S.LOKASI) {
  const { ctx, hitung } = ctxPalsu();
  const s = S.buatSuara({ audioContext: ctx, acak: benih() });
  const sebelum = hitung.src + hitung.osc;
  s.ambience(lokasi, 'siang', 'cerah');
  ok(`ambience ${lokasi} berlapis`, hitung.src + hitung.osc > sebelum &&
    s.status().ambience.lokasi === lokasi,
    `src=${hitung.src} osc=${hitung.osc}`);
  s.berhentiSemua();
}
// alias panggung
{
  const s = S.buatSuara({});
  s.ambience('warung-kopi', 'siang', 'cerah');
  ok('alias warung-kopi -> warung', s.status().ambience.lokasi === 'warung');
  s.ambience('jalan-kampung', 'malam', 'cerah');
  ok('alias jalan-kampung -> kampung', s.status().ambience.lokasi === 'kampung');
  s.berhentiSemua();
}
// cuaca menambah lapisan di atas lokasi yang sama
for (const cuaca of ['hujan-ringan', 'hujan-deras', 'angin', 'badai']) {
  const a = ctxPalsu(), b = ctxPalsu();
  const sa = S.buatSuara({ audioContext: a.ctx, acak: benih() });
  const sb = S.buatSuara({ audioContext: b.ctx, acak: benih() });
  sa.ambience('lapangan', 'siang', 'cerah');
  sb.ambience('lapangan', 'siang', cuaca);
  ok(`cuaca ${cuaca} menambah lapisan`,
    b.hitung.src + b.hitung.osc > a.hitung.src + a.hitung.osc,
    `cerah=${a.hitung.src + a.hitung.osc} ${cuaca}=${b.hitung.src + b.hitung.osc}`);
  sa.berhentiSemua(); sb.berhentiSemua();
}
// anti-tumpuk: ambience sama tidak restart, musik sama tidak restart
{
  const { ctx, hitung } = ctxPalsu();
  const s = S.buatSuara({ audioContext: ctx, acak: benih() });
  s.ambience('minimarket', 'siang', 'cerah');
  const g1 = hitung.gain;
  s.ambience('minimarket', 'siang', 'cerah');
  ok('ambience sama tidak di-restart', hitung.gain === g1);
  s.ambience('bengkel', 'siang', 'cerah'); // transisi lokasi
  ok('transisi lokasi membuat lapisan baru', hitung.gain > g1 &&
    s.status().ambience.lokasi === 'bengkel');
  s.musik('ceria');
  const g2 = hitung.gain;
  s.musik('ceria');
  ok('musik sama tidak di-restart', hitung.gain === g2);
  s.berhentiSemua();
}
// semua mood: pola variasi >= 3 dan benar-benar berbunyi (osc dibuat)
for (const mood of ['ceria', 'tenang', 'malam', 'sedih', 'tegang', 'hangat', 'lucu']) {
  const { ctx, hitung } = ctxPalsu();
  const s = S.buatSuara({ audioContext: ctx, acak: benih() });
  s.musik(mood);
  ok(`musik ${mood} variasi pola`, S.POLA_MUSIK[mood].variasi >= 3 &&
    hitung.osc > 3 && s.status().musik === mood &&
    s.status().musikVariasi === 0,
    `tempo=${S.POLA_MUSIK[mood].tempo} oscAwal=${hitung.osc}`);
  s.berhentiSemua();
  ok(`musik ${mood} berhenti bersih`, s.status().musik === null);
}
// permukaan panggung baru didukung suara.js
ok('permukaan bengkel/minimarket/lapangan/puskesmas/balai-desa',
  ['beton', 'keramik', 'rumput'].every(p => S.PERMUKAAN.includes(p)));
// berhentiSemua: status bersih + node lapisan dihentikan setelah fade
{
  const { ctx, hitung } = ctxPalsu();
  const s = S.buatSuara({ audioContext: ctx, acak: benih() });
  s.ambience('puskesmas', 'malam', 'hujan-deras');
  s.musik('tegang');
  s.langkah('keramik', { x: 0, y: 0, z: 0 }, 1.55, { sumber: 'a' });
  const b = s.langkah('keramik', { x: 0, y: 0, z: 0 }, 1.55, { sumber: 'a' });
  ok('langkah cooldown anti-tumpuk', b === false);
  s.berhentiSemua();
  const st = s.status();
  ok('berhentiSemua status bersih', !st.ambience && !st.musik && st.sumberAktif === 0);
  setTimeout(() => {
    ok('node ambience dihentikan setelah fade', hitung.stop > 0, `stop=${hitung.stop}`);
    console.log(`\n${lulus} lulus, ${gagal} gagal`);
    process.exit(gagal ? 1 : 0);
  }, 500);
}
