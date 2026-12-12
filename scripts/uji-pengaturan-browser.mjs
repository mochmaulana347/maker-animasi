/* Uji browser pengaturan Simple/Advanced + reset + motion:
   Simple default, ubah preset memengaruhi runtime, pencarian,
   reset kategori, reset semua (konfirmasi persis), naskah/kunci
   tidak terhapus, reload setelah reset, Play jalan.
   Pakai: xvfb-run -a node scripts/uji-pengaturan-browser.mjs */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const akar = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTTP = 8769, CDP = 9360;
const server = spawn('python3', ['-m', 'http.server', String(HTTP)],
  { cwd: akar, stdio: 'ignore' });
const chromeDir = fs.readdirSync(process.env.HOME + '/.cache/ms-playwright')
  .filter(d => d.startsWith('chromium-')).sort().pop();
const exe = `${process.env.HOME}/.cache/ms-playwright/${chromeDir}/chrome-linux64/chrome`;
const proc = spawn(exe, ['--no-sandbox', '--use-gl=angle',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  `--remote-debugging-port=${CDP}`, '--remote-debugging-address=127.0.0.1',
  '--user-data-dir=/tmp/chrome-uji-pengaturan', '--disable-dev-shm-usage',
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
  }
  await tunggu(1500);
  cek('Simple Mode default tampil',
    await evalJs(`getComputedStyle(document.getElementById('pengaturanSimple')).display !== 'none'`));
  cek('teknis tersembunyi di Simple',
    await evalJs(`getComputedStyle(document.getElementById('cineGrain').closest('.baris')).display === 'none' ||
      document.getElementById('cineGrain').offsetParent === null`));
  // ubah Simple: Kualitas Animasi -> Cinematic memengaruhi runtime
  const hasilSimple = await evalJs(`(() => {
    const sel = document.querySelector('[data-simple-grup="kualitasAnimasi"]');
    sel.value = 'cinematic'; sel.dispatchEvent(new Event('change'));
    return { halus: document.getElementById('cineHalus').value,
      status: document.getElementById('statusPengaturan').textContent,
      nilai: window.__maker.pengaturan.nilai('kualitasAnimasi') };
  })()`);
  cek('ubah Simple diterapkan ke runtime', hasilSimple.halus === '1.35' &&
    hasilSimple.nilai === 'cinematic', JSON.stringify(hasilSimple));
  // pencarian
  const cari = await evalJs(`(() => {
    const c = document.getElementById('cariPengaturan');
    c.value = 'kamera'; c.dispatchEvent(new Event('input'));
    return document.getElementById('hasilCari').children.length;
  })()`);
  cek('pencarian kamera ketemu', cari > 0, String(cari));
  // Advanced + ubah teknis + indikator Kustom
  const adv = await evalJs(`(() => {
    document.querySelector('#modePengaturan button[data-v="advanced"]').click();
    const g = document.getElementById('cineGrain');
    g.value = 0.4; g.dispatchEvent(new Event('input', {bubbles:true}));
    g.dispatchEvent(new Event('change', {bubbles:true}));
    return { tampil: g.offsetParent !== null,
      badge: document.querySelector('[data-badge="cineGrain"]').textContent,
      nilai: window.__maker.pengaturan.nilai('cineGrain') };
  })()`);
  cek('Advanced tampil + indikator Kustom', adv.tampil &&
    adv.badge === 'Kustom' && adv.nilai === 0.4, JSON.stringify(adv));
  // reset kategori Visual
  const resetKat = await evalJs(`(() => {
    [...document.querySelectorAll('#resetKategori button')]
      .find(b => b.textContent.includes('Visual')).click();
    return { grain: document.getElementById('cineGrain').value,
      badge: document.querySelector('[data-badge="cineGrain"]').textContent };
  })()`);
  cek('reset kategori Visual', resetKat.grain === '0.18' &&
    resetKat.badge === 'Bawaan', JSON.stringify(resetKat));
  // reset semua: modal persis, Batal mempertahankan, Reset Sekarang mereset,
  // naskah + kunci tidak terhapus
  const resetSemua = await evalJs(`(() => {
    const editor = document.getElementById('editor');
    const naskahAwal = editor.value;
    const kunci = document.getElementById('elKunci');
    kunci.value = 'sk-uji-bukan-asli';
    kunci.dispatchEvent(new Event('change', {bubbles:true}));
    document.getElementById('btnResetSemua').click();
    const teks = document.querySelector('#modalReset p').textContent;
    document.getElementById('btnResetBatal').click();
    const setelahBatal = window.__maker.pengaturan.nilai('kualitasAnimasi');
    document.getElementById('btnResetSemua').click();
    document.getElementById('btnResetSekarang').click();
    return { teks, setelahBatal,
      kualitas: window.__maker.pengaturan.nilai('kualitasAnimasi'),
      halus: document.getElementById('cineHalus').value,
      naskahUtuh: JSON.parse(editor.value).judul === JSON.parse(naskahAwal).judul && JSON.parse(editor.value).adegan.length === JSON.parse(naskahAwal).adegan.length,
      kunciUtuh: kunci.value === 'sk-uji-bukan-asli' };
  })()`);
  cek('konfirmasi reset persis', resetSemua.teks ===
    'Semua pengaturan akan dikembalikan ke konfigurasi bawaan Maker. Pengaturan kustom akan hilang. Lanjutkan?');
  cek('Batal mempertahankan kustom', resetSemua.setelahBatal === 'cinematic');
  cek('Reset Sekarang ke bawaan', resetSemua.kualitas === 'standard' &&
    resetSemua.halus === '1', JSON.stringify(resetSemua));
  cek('naskah tidak terhapus reset', resetSemua.naskahUtuh);
  cek('kunci ElevenLabs tidak terhapus reset', resetSemua.kunciUtuh);
  // reload setelah reset: tetap bawaan, naskah ada
  await kirim('Page.reload');
  for (let i = 0; i < 60; i++) {
    await tunggu(1000);
    if (await evalJs(`!!(window.__maker && window.__maker.naskah)`).catch(() => false)) break;
  }
  await tunggu(1200);
  const reload = await evalJs(`({
    kualitas: window.__maker.pengaturan.nilai('kualitasAnimasi'),
    grain: window.__maker.pengaturan.nilai('cineGrain'),
    judul: window.__maker.naskah.judul })`);
  cek('reload setelah reset konsisten', reload.kualitas === 'standard' &&
    reload.grain === 0.18 && !!reload.judul, JSON.stringify(reload));
  // Play jalan (motion runtime tidak membekukan)
  const play = await evalJs(`(async () => {
    window.__maker.setWaktu(1); const t0 = window.__maker.tSekarang;
    window.__maker.putar();
    await new Promise(r => setTimeout(r, 2500));
    const t1 = window.__maker.tSekarang;
    window.__maker.pause();
    return { t0, t1 };
  })()`);
  cek('Play maju', play.t1 > play.t0, JSON.stringify(play));
  cek('tanpa exception', exceptions.length === 0, exceptions.join(' | ').slice(0, 300));
} finally {
  proc.kill(); server.kill();
}
console.log(gagal ? `\n${gagal} GAGAL` : '\nSemua lulus');
process.exit(gagal ? 1 : 0);
