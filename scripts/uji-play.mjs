// Uji regresi tombol Play (headless Chromium via CDP):
// muat app, klik Play sungguhan, pastikan waktu timeline BENAR-BENAR
// berjalan dan tidak ada exception. Regresi v1.8.0: suaraFrame memakai
// variabel `kamera` yang tidak ada -> frame pertama Play melempar
// ReferenceError, loop rAF mati, Play diam di 0:00 tanpa pesan.
// Regresi v2.2.0: aturKamera membaca `setKamera` tak terdefinisi ->
// Play berhenti di adegan berkamera.target. Uji ini memutar SEMUA
// contoh/*.json (termasuk demo v22) dari adegan ber-target pertama.
// Pakai: xvfb-run -a node scripts/uji-play.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const akar = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTTP = 8767, CDP = 9358;
const server = spawn('python3', ['-m', 'http.server', String(HTTP)],
  { cwd: akar, stdio: 'ignore' });
const chromeDir = fs.readdirSync(process.env.HOME + '/.cache/ms-playwright')
  .filter(d => d.startsWith('chromium-')).sort().pop();
const exe = `${process.env.HOME}/.cache/ms-playwright/${chromeDir}/chrome-linux64/chrome`;
const proc = spawn(exe, ['--no-sandbox', '--use-gl=angle',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  `--remote-debugging-port=${CDP}`, '--remote-debugging-address=127.0.0.1',
  `--user-data-dir=${fs.mkdtempSync('/tmp/chrome-uji-play-')}`, '--disable-dev-shm-usage',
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
      exceptions.push(m.params.exceptionDetails.exception?.description ||
        JSON.stringify(m.params.exceptionDetails));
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
  await kirim('Page.navigate', { url: `http://127.0.0.1:${HTTP}/ui/index.html` });
  for (let i = 0; i < 60; i++) {
    await tunggu(1000);
    if (await evalJs(`!!(window.__maker && window.__maker.naskah)`).catch(() => false)) break;
    if (i === 59) throw new Error('app tidak siap: ' + exceptions.join(' | '));
  }
  await evalJs(`document.getElementById('cineTotal').value = 0;
    document.getElementById('bayangan').value = 0; 'ringan'`);

  async function ujiPlay(label, muatExpr) {
    if (muatExpr) await evalJs(muatExpr);
    // resolusi kecil agar swiftshader tidak menyiksa: jalur kode sama
    await evalJs(`(async () => { const n = JSON.parse(JSON.stringify(window.__maker.naskah));
      if ((n.resolusi || 720) > 360) { n.resolusi = 360;
        await window.__maker.terapkanNaskah(n); } return 'kecil'; })()`);
    await evalJs(`document.getElementById('cineTotal').value = 0;
      document.getElementById('bayangan').value = 0; 'ringan'`);
    await tunggu(200);
    // Lompat ke adegan berkamera.target pertama (jalur smart-camera
    // yang meledak di v2.2.0), atau awal bila tidak ada.
    const t0 = await evalJs(`(() => {
      const n = window.__maker.naskah; let acc = 0, t = 0;
      for (const a of n.adegan) {
        if (a.kamera && a.kamera.target) { t = acc + 0.1; break; }
        acc += a.durasi;
      }
      window.__maker.setWaktu(t); return t; })()`);
    await evalJs(`document.getElementById('btnMain').click(); 'klik Play'`);
    let s = null;
    for (let i = 0; i < 30; i++) {
      await tunggu(1000);
      s = await evalJs(`({ t: window.__maker.tSekarang,
        main: window.__maker.main,
        waktu: document.getElementById('waktu').textContent,
        status: document.getElementById('status').textContent })`);
      if (s.t > t0 + 0.5 || !s.main) break;
    }
    cek(label + ': Play jalan dari adegan ber-target',
      s.t > t0 + 0.5 && s.main && !/error/i.test(s.status),
      `t0=${t0.toFixed(2)} t=${s.t.toFixed(2)} waktu="${s.waktu}" status="${s.status}"`);
    await evalJs(`if (window.__maker.main) document.getElementById('btnMain').click(); 'jeda'`);
    await tunggu(200);
  }

  await ujiPlay('contoh bawaan');
  const berkasContoh = fs.readdirSync(path.join(akar, 'contoh'))
    .filter(f => f.endsWith('.json')).sort();
  for (const f of berkasContoh) {
    await ujiPlay('contoh ' + f, `(async () => {
      const n = await (await fetch('../contoh/${f}')).json();
      await window.__maker.terapkanNaskah(n); return n.judul; })()`);
  }
  cek('tanpa exception', exceptions.length === 0, exceptions.join(' | ').slice(0, 400));
  ws.close();
} finally {
  proc.kill(); server.kill();
}
console.log(gagal ? `${gagal} GAGAL` : 'SEMUA LULUS');
process.exit(gagal ? 1 : 0);
