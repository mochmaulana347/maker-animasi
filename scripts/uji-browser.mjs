// Uji browser headless (Xvfb + Chromium): muat app, validator contoh
// fisik + regresi Kentongan v2, screenshot QC.
// Pakai: python3 -m http.server 8766 & xvfb-run -a node scripts/uji-browser.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const PORT = 9351;
const chrome = fs.readdirSync(process.env.HOME + '/.cache/ms-playwright')
  .filter(d => d.startsWith('chromium-')).sort().pop();
const exe = `${process.env.HOME}/.cache/ms-playwright/${chrome}/chrome-linux64/chrome`;
const proc = spawn(exe, ['--no-sandbox', '--use-gl=angle',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  `--remote-debugging-port=${PORT}`, '--remote-debugging-address=127.0.0.1',
  '--user-data-dir=/tmp/chrome-uji-maker', '--disable-dev-shm-usage',
  '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });
const tunggu = ms => new Promise(r => setTimeout(r, ms));
let daftar;
for (let i = 0; i < 40; i++) {
  try { daftar = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); break; }
  catch { await tunggu(500); }
}
if (!daftar) { proc.kill(); throw new Error('chrome tidak start'); }
const ws = new WebSocket(daftar[0].webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0; const pending = new Map(); const consoleLog = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown')
    consoleLog.push('EXCEPTION: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 300));
};
const kirim = (method, params = {}) => new Promise(r => {
  const i = ++id; pending.set(i, r);
  ws.send(JSON.stringify({ id: i, method, params }));
});
async function evalJs(expr) {
  const r = await kirim('Runtime.evaluate',
    { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails)
    throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result.result.value;
}
await kirim('Runtime.enable'); await kirim('Page.enable');
await kirim('Page.navigate', { url: 'http://127.0.0.1:8766/ui/index.html' });
for (let i = 0; i < 40; i++) {
  await tunggu(1000);
  if (await evalJs(`!!(window.__maker && window.__maker.naskah)`).catch(() => false)) break;
  if (i === 39) throw new Error('app tidak siap: ' + consoleLog.join(' | '));
}
await evalJs(`document.getElementById('cineTotal').value = 0;
  document.getElementById('bayangan').value = 0; 'ringan'`);
console.log('status awal:', await evalJs(`document.getElementById('status').textContent`));
const hasil = await evalJs(`(async () => {
  const n = await (await fetch('../contoh/08-uji-fisik.json')).json();
  await window.__maker.terapkanNaskah(n);
  const t0 = performance.now();
  const v = window.__maker.jalankanValidator();
  const msValidator = Math.round(performance.now() - t0);
  for (let t = 0; t < window.__maker.totalDurasi; t += 2)
    window.__maker.gambarFrame(t, 1/10);
  return { durasi: window.__maker.totalDurasi, msValidator,
    masalah: v.map(m => m.jenis + '@' + m.mulai.toFixed(1) + ' ' + m.pesan) };
})()`);
console.log('uji-fisik durasi:', hasil.durasi, 'validator ms:', hasil.msValidator);
console.log('validator uji-fisik:', hasil.masalah.length, hasil.masalah);
const kent = JSON.parse(fs.readFileSync(
  process.env.HOME + '/workspace/your_files/maker-animasi/naskah-kentongan-yang-hilang-v2.json', 'utf8'));
await evalJs(`window.__kent = ${JSON.stringify(kent)}; 'ok'`);
const hasil2 = await evalJs(`(async () => {
  await window.__maker.terapkanNaskah(window.__kent);
  const t0 = performance.now();
  const v = window.__maker.jalankanValidator();
  const msValidator = Math.round(performance.now() - t0);
  for (let t = 0; t < 6; t += 2) window.__maker.gambarFrame(t, 1/10);
  const ringkas = {};
  for (const m of v) ringkas[m.jenis] = (ringkas[m.jenis] || 0) + 1;
  return { durasi: window.__maker.totalDurasi, msValidator, total: v.length, ringkas,
    contoh: v.slice(0, 8).map(m => m.jenis + '@' + m.mulai.toFixed(1) + ' ' + m.pesan) };
})()`);
console.log('kentongan v2:', JSON.stringify(hasil2, null, 1));
console.log('viz:', await evalJs(`(async () => {
  const n = await (await fetch('../contoh/08-uji-fisik.json')).json();
  await window.__maker.terapkanNaskah(n);
  for (const id of ['vizCollider','vizKontak','vizCG','vizJejak'])
    document.getElementById(id).checked = true;
  for (let t = 0; t < 4; t += 2) window.__maker.gambarFrame(t, 1/10);
  const v = window.__maker.jalankanValidator();
  return 'viz anak=' + window.__maker.grupViz.children.length +
    ' terlihat=' + window.__maker.grupViz.visible + ' masalah=' + v.length;
})()`));
await tunggu(500);
const shot = await kirim('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('/tmp/qc-fisik.png', Buffer.from(shot.result.data, 'base64'));
console.log('screenshot /tmp/qc-fisik.png');
console.log('exceptions:', consoleLog);
ws.close(); proc.kill();
process.exit(consoleLog.length ? 1 : 0);
