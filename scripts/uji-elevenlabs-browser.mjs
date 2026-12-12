/* Uji browser ElevenLabs dengan MOCK API (tanpa kunci asli):
   panel tampil, tes koneksi + daftar suara, generate dialog masuk cache,
   Play tetap jalan, WAV campuran render Kualitas berisi audio.
   Pakai: xvfb-run -a node scripts/uji-elevenlabs-browser.mjs */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const akar = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTTP = 8768, CDP = 9359;
const server = spawn('python3', ['-m', 'http.server', String(HTTP)],
  { cwd: akar, stdio: 'ignore' });
const chromeDir = fs.readdirSync(process.env.HOME + '/.cache/ms-playwright')
  .filter(d => d.startsWith('chromium-')).sort().pop();
const exe = `${process.env.HOME}/.cache/ms-playwright/${chromeDir}/chrome-linux64/chrome`;
const proc = spawn(exe, ['--no-sandbox', '--use-gl=angle',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  `--remote-debugging-port=${CDP}`, '--remote-debugging-address=127.0.0.1',
  '--user-data-dir=/tmp/chrome-uji-elevenlabs', '--disable-dev-shm-usage',
  '--autoplay-policy=no-user-gesture-required',
  '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });
const tunggu = ms => new Promise(r => setTimeout(r, ms));
let gagal = 0;
const cek = (nama, ok, detail = '') => {
  console.log((ok ? 'LULUS ' : 'GAGAL ') + nama + (detail ? ' — ' + detail : ''));
  if (!ok) gagal++;
};
try {
  let daftar;
  for (let i = 0; i < 40; i++) {
    try { daftar = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json(); break; }
    catch { await tunggu(500); }
  }
  if (!daftar) throw new Error('chrome tidak start');
  const ws = new WebSocket(daftar[0].webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let id = 0; const pending = new Map(); const exceptions = [];
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown')
      exceptions.push(m.params.exceptionDetails.exception?.description || '');
  };
  const kirim = (method, params = {}) => new Promise(r => {
    const i = ++id; pending.set(i, r);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  async function evalJs(expr) {
    const r = await kirim('Runtime.evaluate',
      { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails)
      throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 900));
    return r.result.result.value;
  }
  await kirim('Runtime.enable'); await kirim('Page.enable');
  await kirim('Page.navigate', { url: `http://127.0.0.1:${HTTP}/ui/index.html` });
  for (let i = 0; i < 60; i++) {
    await tunggu(1000);
    if (await evalJs(`!!(window.__maker && window.__maker.naskah)`).catch(() => false)) break;
    if (i === 59) throw new Error('app tidak siap: ' + exceptions.join(' | '));
  }
  await evalJs(`document.getElementById('cineTotal').value = 0;
    document.getElementById('bayangan').value = 0; 'ringan'`);
  cek('panel ElevenLabs tampil',
    await evalJs(`!!(document.getElementById('elKunci') &&
      document.getElementById('elGenerate') &&
      document.getElementById('elKunci').type === 'password')`));

  // Mock API ElevenLabs di halaman: subscription, voices, TTS -> WAV sine.
  await evalJs(`(() => {
    window.confirm = () => true;
    const wav = () => {
      const sr = 22050, n = Math.floor(sr * 0.7);
      const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
      const tulis = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
      tulis(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); tulis(8, 'WAVEfmt ');
      v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true);
      v.setUint16(32, 2, true); v.setUint16(34, 16, true); tulis(36, 'data');
      v.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++)
        v.setInt16(44 + i * 2, Math.sin(i / sr * 2 * Math.PI * 220) * 12000, true);
      return buf;
    };
    window.__mockPanggilan = [];
    window.fetch = async (url, init) => {
      window.__mockPanggilan.push(String(url));
      if (String(url).endsWith('/v1/user/subscription'))
        return { ok: true, json: async () => ({ tier: 'creator',
          character_count: 0, character_limit: 100000 }) };
      if (String(url).endsWith('/v1/voices'))
        return { ok: true, json: async () => ({ voices: [
          { voice_id: 'v-ibu', name: 'Sari', labels: { gender: 'female', age: 'middle_aged' } },
          { voice_id: 'v-muda', name: 'Bima', labels: { gender: 'male', age: 'young' } },
        ] }) };
      if (String(url).includes('/v1/text-to-speech/'))
        return { ok: true, arrayBuffer: async () => wav() };
      return { ok: false, status: 404, json: async () => ({}) };
    };
    const inp = document.getElementById('elKunci');
    inp.value = 'sk-mock-bukan-asli';
    inp.dispatchEvent(new Event('change'));
    return 'mock siap';
  })()`);
  await evalJs(`document.getElementById('elTes').click(); 'tes'`);
  await tunggu(1500);
  const statusTes = await evalJs(`document.getElementById('elStatus').textContent`);
  cek('tes koneksi mock + daftar suara', /Terhubung/.test(statusTes), statusTes);
  const estimasi = await evalJs(`document.getElementById('elEstimasi').textContent`);
  cek('perkiraan kuota tampil', /karakter/.test(estimasi), estimasi);

  await evalJs(`document.getElementById('elGenerate').click(); 'generate'`);
  let statusGen = '';
  for (let i = 0; i < 30; i++) {
    await tunggu(1000);
    statusGen = await evalJs(`document.getElementById('elStatus').textContent`);
    if (/siap|berhenti/.test(statusGen)) break;
  }
  cek('generate dialog mock masuk cache', /siap/.test(statusGen), statusGen);
  cek('audio dialog ter-decode',
    await evalJs(`window.__maker.elAudio.size`) > 0);
  cek('kunci tidak masuk editor naskah',
    !(await evalJs(`document.getElementById('editor').value.includes('sk-mock')`)));

  const wavLen = await evalJs(
    `window.__maker.buatWavCampuran().then(s => s.length)`);
  cek('WAV campuran render Kualitas terbuat', wavLen > 10000, 'base64 ' + wavLen);

  await evalJs(`document.getElementById('btnMain').click(); 'play'`);
  let t = 0;
  for (let i = 0; i < 25; i++) {
    await tunggu(1000);
    t = await evalJs(`window.__maker.tSekarang`);
    if (t > 1) break;
  }
  cek('Play tetap jalan dengan dialog ElevenLabs', t > 1, 't=' + t);
  cek('tanpa exception', exceptions.length === 0, exceptions.join(' | '));
  ws.close();
} finally {
  proc.kill(); server.kill();
}
console.log(gagal ? `\n${gagal} GAGAL` : '\nSEMUA LULUS');
process.exit(gagal ? 1 : 0);
