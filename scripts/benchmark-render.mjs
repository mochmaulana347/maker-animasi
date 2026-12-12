// Benchmark encode frame render Kualitas (headless Chromium + SwiftShader).
// Mengukur jalur lama (toDataURL sinkron + kirim serial) vs alternatif
// (toBlob async + base64 + kirim pipeline terbatas). Invoke Tauri disimulasikan
// dengan tunda tetap (IPC + tulis disk) karena di browser tidak ada Tauri.
// Catatan jujur: gambarFrame di SwiftShader (CPU) jauh lebih lambat dari GPU
// laptop; yang representatif adalah biaya encode canvas 720x1280 + pola
// serial vs pipeline-nya, bukan FPS absolut.
// Pakai: node scripts/benchmark-render.mjs [jumlahFrame] [tundaInvokeMs]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const akar = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.glb': 'model/gltf-binary', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const p = path.join(akar, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(akar) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) {
    res.writeHead(404); return res.end();
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const portHttp = server.address().port;

const N = +(process.argv[2] || 30);
const TUNDA = +(process.argv[3] || 5);
const PORT = 9357;
const chrome = fs.readdirSync(process.env.HOME + '/.cache/ms-playwright')
  .filter(d => d.startsWith('chromium-')).sort().pop();
const exe = `${process.env.HOME}/.cache/ms-playwright/${chrome}/chrome-linux64/chrome`;
const proc = spawn(exe, ['--no-sandbox', '--use-gl=angle',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  `--remote-debugging-port=${PORT}`, '--remote-debugging-address=127.0.0.1',
  '--user-data-dir=/tmp/chrome-benchmark-render', '--disable-dev-shm-usage',
  '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });
const tunggu = ms => new Promise(r => setTimeout(r, ms));
let daftar;
for (let i = 0; i < 40; i++) {
  try { daftar = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break; }
  catch { await tunggu(500); }
}
if (!daftar) { proc.kill(); server.close(); throw new Error('chrome tidak start'); }
const ws = new WebSocket(daftar[0].webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0; const pending = new Map();
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
};
const kirim = (method, params = {}) => new Promise(r => {
  const i = ++id; pending.set(i, r);
  ws.send(JSON.stringify({ id: i, method, params }));
});
async function evalJs(expr) {
  const r = await kirim('Runtime.evaluate',
    { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails)
    throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 800));
  return r.result.result.value;
}
await kirim('Runtime.enable'); await kirim('Page.enable');
// stub Tauri sebelum app.js dimuat: catat frame, tunda IPC/disk tetap
await kirim('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__benchInvoke = { frame: 0, byte: 0 };
  window.__TAURI__ = { core: { invoke: async (cmd, arg) => {
    if (cmd === 'siapkan_folder_render') return '/tmp/bench';
    if (cmd === 'simpan_frame') {
      window.__benchInvoke.frame++; window.__benchInvoke.byte += (arg.data || '').length;
      await new Promise(r => setTimeout(r, ${TUNDA})); return null;
    }
    if (cmd === 'encode_mp4') return '/tmp/bench/hasil.mp4';
    return null;
  } } };` });
await kirim('Page.navigate', { url: `http://127.0.0.1:${portHttp}/ui/index.html` });
for (let i = 0; i < 60; i++) {
  await tunggu(1000);
  if (await evalJs(`!!(window.__maker && window.__maker.naskah)`).catch(() => false)) break;
  if (i === 59) throw new Error('app tidak siap');
}

const hasil = await evalJs(`(async () => {
  const M = window.__maker, layar = document.getElementById('layar');
  const N = ${N}, TUNDA = ${TUNDA};
  const dur = M.totalDurasi;
  const waktuFrame = f => (f % 90) / 30 % Math.max(1, dur - 0.1);
  const invokeSim = async data => { await new Promise(r => setTimeout(r, TUNDA)); return data.length; };
  const b64Chunk = buf => { const b = new Uint8Array(buf); let s = '';
    for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768));
    return btoa(s); };
  const blobKeB64Reader = blob => new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result).split(',')[1]);
    fr.onerror = rej; fr.readAsDataURL(blob); });
  const toBlobP = () => new Promise(res => layar.toBlob(res, 'image/jpeg', 0.92));
  // pemanasan (shader compile, pola grain, dll)
  for (let f = 0; f < 3; f++) { M.gambarFrame(waktuFrame(f), 1/30); layar.toDataURL('image/jpeg', 0.92); }
  async function ukur(nama, fn) {
    const t0 = performance.now(); const byte = await fn();
    const ms = performance.now() - t0;
    return { nama, totalMs: Math.round(ms), msPerFrame: +(ms / N).toFixed(1), bytePerFrame: Math.round(byte / N) };
  }
  const keluar = [];
  // A: jalur lama persis — gambar, toDataURL sinkron, await kirim, ulangi
  keluar.push(await ukur('A lama: toDataURL + kirim serial', async () => {
    let byte = 0;
    for (let f = 0; f < N; f++) {
      M.gambarFrame(waktuFrame(f), 1/30);
      byte += await invokeSim(layar.toDataURL('image/jpeg', 0.92).split(',')[1]);
    } return byte;
  }));
  // B: toBlob + arrayBuffer + btoa chunk, serial
  keluar.push(await ukur('B toBlob + btoa chunk serial', async () => {
    let byte = 0;
    for (let f = 0; f < N; f++) {
      M.gambarFrame(waktuFrame(f), 1/30);
      const blob = await toBlobP();
      byte += await invokeSim(b64Chunk(await blob.arrayBuffer()));
    } return byte;
  }));
  // C: toBlob + FileReader (base64 native async), serial
  keluar.push(await ukur('C toBlob + FileReader serial', async () => {
    let byte = 0;
    for (let f = 0; f < N; f++) {
      M.gambarFrame(waktuFrame(f), 1/30);
      byte += await invokeSim(await blobKeB64Reader(await toBlobP()));
    } return byte;
  }));
  // D: pipeline — encode+kirim frame f jalan saat frame f+1 digambar (maks 3)
  keluar.push(await ukur('D toBlob+FileReader pipeline maks3', async () => {
    let byte = 0; const antre = [];
    for (let f = 0; f < N; f++) {
      M.gambarFrame(waktuFrame(f), 1/30);
      const p = toBlobP().then(blobKeB64Reader).then(d => invokeSim(d)).then(b => { byte += b; });
      antre.push(p);
      if (antre.length >= 3) await antre.shift();
    }
    await Promise.all(antre); return byte;
  }));
  // E: encode saja tanpa gambarFrame (canvas statis) — biaya murni encode
  M.gambarFrame(1, 1/30);
  const encodeSaja = {};
  let t0 = performance.now();
  for (let f = 0; f < N; f++) layar.toDataURL('image/jpeg', 0.92);
  encodeSaja.toDataURL = +((performance.now() - t0) / N).toFixed(1);
  t0 = performance.now();
  for (let f = 0; f < N; f++) await blobKeB64Reader(await toBlobP());
  encodeSaja.toBlobFileReaderSerial = +((performance.now() - t0) / N).toFixed(1);
  t0 = performance.now();
  { const antre = [];
    for (let f = 0; f < N; f++) { antre.push(toBlobP().then(blobKeB64Reader));
      if (antre.length >= 3) await antre.shift(); }
    await Promise.all(antre); }
  encodeSaja.toBlobFileReaderPipeline3 = +((performance.now() - t0) / N).toFixed(1);
  // F: pipeline renderKualitas sungguhan bila terekspos (sesudah optimasi)
  let pipelineAsli = null;
  if (M.renderKualitas) {
    // naskah mungil 2 detik supaya pipeline penuh terukur tanpa render
    // contoh utuh (SwiftShader CPU sangat lambat)
    await M.terapkanNaskah({ judul: 'Bench', rasio: '9:16', resolusi: 720, fps: 30,
      panggung: 'jalan-kampung', waktu: 'siang', cuaca: 'cerah',
      pemeran: [{ id: 'pakrt', nama: 'Pak RT', skin: 'pak-rt', posisi: [0, 0] }],
      adegan: [{ durasi: 1, kamera: { preset: 'mata', gerakan: 'diam' },
        aksi: [{ pemeran: 'pakrt', animasi: 'lambai' }],
        dialog: [{ pemeran: 'pakrt', teks: 'Halo warga!' }] }] });
    window.__benchInvoke = { frame: 0, byte: 0 };
    const fpsEl = document.getElementById('fps'); const fpsLama = fpsEl.value;
    fpsEl.value = '30';
    const tA = performance.now();
    await M.renderKualitas();
    pipelineAsli = { totalMs: Math.round(performance.now() - tA),
      frame: window.__benchInvoke.frame,
      msPerFrame: +((performance.now() - tA) / Math.max(1, window.__benchInvoke.frame)).toFixed(1),
      preset: M.presetRender ? M.presetRender() : null };
    fpsEl.value = fpsLama;
  }
  return { layar: [layar.width, layar.height], durasiNaskah: dur, hasil: keluar, encodeSaja, pipelineAsli,
    presetEl: !!document.getElementById('presetRender') };
})()`);
console.log(`canvas ${hasil.layar.join('x')}, N=${N} frame, tunda invoke simulasi ${TUNDA}ms, naskah ${hasil.durasiNaskah.toFixed(1)}dtk`);
for (const h of hasil.hasil)
  console.log(`${h.nama}: ${h.msPerFrame} ms/frame (total ${h.totalMs}ms, ~${h.bytePerFrame} byte b64/frame)`);
console.log('encode saja ms/frame:', JSON.stringify(hasil.encodeSaja));
if (hasil.pipelineAsli) console.log('pipeline renderKualitas asli:', JSON.stringify(hasil.pipelineAsli));
console.log('select presetRender di panel:', hasil.presetEl ? 'ada' : 'tidak ada');
ws.close(); proc.kill(); server.close();
