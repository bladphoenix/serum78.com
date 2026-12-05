#!/usr/bin/env node
// Server aplikasi pendataan Serum78 (Node.js, tanpa dependensi npm).
//   node --no-warnings=ExperimentalWarning app/server.mjs
// Mendengarkan 127.0.0.1:${PORT} (bawaan 3078). nginx meneruskan /aplikasi dan /api/ ke sini.
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { bacaKonfigurasi, VERSI } from './config.mjs';
import { bukaDb, bersihkanKedaluwarsa } from './lib/db.mjs';
import { DataSitus } from './lib/data-situs.mjs';
import { Cangkang } from './lib/cangkang.mjs';
import { Router } from './lib/router.mjs';
import { Konteks, GalatHttp, jalurStatis, sajikanStatis } from './lib/http.mjs';
import { muatSesi, perpanjangSesi, COOKIE_SESI } from './lib/sesi.mjs';
import { originSah, cekCsrfSesi, cekCsrfTamu, FIELD_CSRF, COOKIE_CSRF_TAMU } from './lib/csrf.mjs';
import { html } from './lib/html.mjs';
import * as rUmum from './routes/umum.mjs';
import * as rAuth from './routes/auth.mjs';
import * as rAkun from './routes/akun.mjs';
import * as rLahan from './routes/lahan.mjs';
import * as rUji from './routes/uji-tanah.mjs';
import * as rMusim from './routes/musim.mjs';
import * as rCatatan from './routes/catatan.mjs';
import * as rLaporan from './routes/laporan.mjs';
import * as rEkspor from './routes/ekspor.mjs';
import * as rAdmin from './routes/admin.mjs';
import * as rPetani from './routes/petani.mjs';
import * as rApi from './routes/api.mjs';

export function buatRouter() {
  const r = new Router();
  for (const m of [rUmum, rAuth, rAkun, rLahan, rUji, rMusim, rCatatan, rLaporan, rEkspor, rAdmin, rPetani]) m.daftarkan(r);
  return r;
}

const JUDUL_GALAT = {
  400: 'Permintaan tidak valid', 403: 'Akses ditolak', 404: 'Halaman tidak ditemukan', 405: 'Metode tidak diizinkan',
  413: 'Data terlalu besar', 414: 'Alamat terlalu panjang', 415: 'Jenis data tidak didukung', 429: 'Terlalu banyak permintaan',
  500: 'Terjadi kesalahan', 503: 'Layanan belum siap'
};

function halamanGalat(c, status, pesan, galatAsli) {
  if (c.terkirim) return;
  const judul = JUDUL_GALAT[status] || 'Galat';
  if (c.path.startsWith('/api/')) return c.json(status, { ok: false, galat: pesan || judul }, { 'Access-Control-Allow-Origin': '*' });
  const teks = pesan || (status === 404 ? 'Halaman atau data yang Anda cari tidak ada, sudah dihapus, atau bukan milik akun Anda.' : judul);
  const jejak = !c.konfig.produksi && galatAsli && galatAsli.stack ? html`<pre class="jejak-galat">${galatAsli.stack}</pre>` : '';
  const tombol = c.pengguna
    ? html`<a class="btn" href="/aplikasi/">Ke dasbor</a><a class="btn btn-secondary" href="/aplikasi/lahan">Lahan saya</a>`
    : html`<a class="btn" href="/aplikasi/">Halaman aplikasi</a><a class="btn btn-secondary" href="/">Beranda Serum78</a>`;
  c.flash = null;
  c.halaman({
    status, judul, aktif: '',
    remahRoti: [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: judul }],
    isi: html`<div class="empty galat-kotak"><p class="kode-galat">${status}</p><p>${teks}</p><div class="btn-row tengah">${tombol}</div></div>${jejak}`
  });
}

async function prosesAplikasi(app, c) {
  // Sesi dimuat lebih dulu agar halaman galat (404/405) tetap menampilkan menu pengguna.
  const idSesi = c.cookies[COOKIE_SESI];
  if (idSesi) {
    const s = muatSesi(c.db, idSesi);
    if (s) {
      c.sesi = s;
      c.pengguna = s.pengguna;
      if (perpanjangSesi(c.db, s, c.konfig.sesiHari)) c.aturCookie(COOKIE_SESI, idSesi, { maxAge: c.konfig.sesiHari * 86400, path: '/' });
    } else {
      c.hapusCookie(COOKIE_SESI, '/');
    }
  }

  const cocok = app.router.cocokkan(c.metode, c.path);
  if (!cocok) throw new GalatHttp(404);
  if (cocok.metodeLain) {
    c.headerTambahan.Allow = cocok.metodeLain.join(', ');
    throw new GalatHttp(405, 'Metode tidak diizinkan untuk alamat ini.');
  }
  const { rute, params } = cocok;
  c.params = params;
  const opsi = rute.opsi || {};

  const perluMasuk = (opsi.auth || 'wajib') === 'wajib' || opsi.admin;
  if (c.metode === 'POST') {
    const situs = String(c.req.headers['sec-fetch-site'] || '').toLowerCase();
    if (situs === 'cross-site') throw new GalatHttp(403, 'Permintaan lintas situs ditolak.');
    if (!originSah(c.req.headers.origin, c.req.headers.host, c.konfig.baseHost)) throw new GalatHttp(403, 'Asal permintaan (Origin) tidak diizinkan.');
    await c.bacaBadan();
    if (perluMasuk && !c.pengguna) return c.alihkan('/aplikasi/masuk', { t: 'warn', m: 'Sesi Anda telah berakhir. Silakan masuk kembali.' });
    const kiriman = c.body.get(FIELD_CSRF);
    if (opsi.csrf === 'tamu') {
      if (!cekCsrfTamu(app.kunciCsrf, c.cookies[COOKIE_CSRF_TAMU], kiriman)) throw new GalatHttp(403, 'Formulir kedaluwarsa atau tidak sah. Muat ulang halaman lalu coba lagi.');
    } else if (c.sesi) {
      if (!cekCsrfSesi(c.sesi, kiriman)) throw new GalatHttp(403, 'Formulir kedaluwarsa atau tidak sah. Muat ulang halaman lalu coba lagi.');
    } else if (opsi.tanpaSesi) {
      return c.alihkan(opsi.tanpaSesi);
    } else {
      throw new GalatHttp(403, 'Formulir tidak sah.');
    }
  } else if (perluMasuk && !c.pengguna) {
    const lanjut = c.path + (c.url.search || '');
    return c.alihkan(`/aplikasi/masuk?lanjut=${encodeURIComponent(lanjut)}`, { t: 'info', m: 'Silakan masuk terlebih dahulu.' });
  }
  if (opsi.admin && !c.pengguna.admin) throw new GalatHttp(403, 'Halaman ini hanya untuk admin.');

  await rute.handler(c);
  if (!c.terkirim) throw new Error(`Rute ${rute.metode} ${rute.pola} tidak mengirim tanggapan`);
}

async function tangani(app, req, res) {
  const mulai = performance.now();
  const c = new Konteks(app, req, res);
  try {
    if (req.url.length > 4096) throw new GalatHttp(414);
    if (c.urlRusak) throw new GalatHttp(400);
    if (!['GET', 'HEAD', 'POST', 'OPTIONS'].includes(c.metode)) {
      c.headerTambahan.Allow = 'GET, HEAD, POST, OPTIONS';
      throw new GalatHttp(405);
    }
    const p = c.path;
    if (p.startsWith('/api/')) await rApi.tangani(c);
    else if (p === '/aplikasi' || p.startsWith('/aplikasi/')) {
      if (c.metode === 'OPTIONS') { c.headerTambahan.Allow = 'GET, HEAD, POST'; throw new GalatHttp(405); }
      await prosesAplikasi(app, c);
    } else if (app.konfig.sajikanStatis && jalurStatis(p) && (c.metode === 'GET' || c.metode === 'HEAD')) sajikanStatis(c);
    else if (p === '/' && !app.konfig.produksi) c.alihkan('/aplikasi/');
    else throw new GalatHttp(404);
  } catch (e) {
    const status = e instanceof GalatHttp ? e.status : 500;
    // Jejak tumpukan hanya ke log server (stdout/journald), tidak pernah ke halaman produksi.
    if (status >= 500) console.error(`[galat] ${c.metode} ${c.path}:`, e && e.stack ? e.stack : e);
    if (status === 413 || status === 415) c.headerTambahan.Connection = 'close';
    try {
      halamanGalat(c, status, e instanceof GalatHttp ? (e.message.startsWith('HTTP ') ? '' : e.message) : '', status >= 500 ? e : null);
    } catch (e2) {
      console.error('[galat] gagal merender halaman galat:', e2);
      if (!c.terkirim) c.teks(status, `${status} ${JUDUL_GALAT[status] || 'Galat'}`);
    }
  } finally {
    if (app.konfig.logPermintaan) {
      const ms = (performance.now() - mulai).toFixed(1);
      console.log(`${new Date().toISOString()} ${c.ip} ${c.metode} ${c.path.slice(0, 200)} ${c.status || res.statusCode} ${ms}ms`);
    }
  }
}

/** Bangun aplikasi (dipakai server & uji). */
export function buatAplikasi(konfig) {
  const db = bukaDb(konfig.dbPath);
  const app = {
    konfig,
    db,
    data: new DataSitus(konfig.publicDir),
    cangkang: new Cangkang(konfig.shellPath, konfig.baseUrl),
    router: buatRouter(),
    kunciFlash: crypto.createHmac('sha256', konfig.rahasia).update('serum78:flash').digest(),
    kunciCsrf: crypto.createHmac('sha256', konfig.rahasia).update('serum78:csrf-tamu').digest(),
    cacheApi: new Map()
  };
  bersihkanKedaluwarsa(db);
  // Muat data situs & cangkang saat mulai (selanjutnya dimuat ulang otomatis bila mtime berubah).
  app.data.muatSemua();
  app.cangkang.ambil();
  const server = http.createServer((req, res) => { tangani(app, req, res); });
  server.headersTimeout = 20000;
  server.requestTimeout = 30000;
  server.keepAliveTimeout = 5000;
  const pembersih = setInterval(() => {
    try { bersihkanKedaluwarsa(db); } catch (e) { console.error('[pembersih]', e.message); }
  }, 10 * 60 * 1000);
  pembersih.unref();
  app.server = server;
  let ditutup = false;
  app.tutup = () => new Promise((resolve) => {
    if (ditutup) return resolve();
    ditutup = true;
    clearInterval(pembersih);
    server.close(() => { db.close(); resolve(); });
    if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections();
    setTimeout(() => { if (typeof server.closeAllConnections === 'function') server.closeAllConnections(); }, 3000).unref();
  });
  return app;
}

const utama = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (utama) {
  const konfig = bacaKonfigurasi();
  const app = buatAplikasi(konfig);
  app.server.listen(konfig.port, konfig.host, () => {
    console.log(`Serum78 aplikasi ${VERSI} (${konfig.nodeEnv}) mendengarkan http://${konfig.host}:${konfig.port}/aplikasi/ — DB ${konfig.dbPath}`);
  });
  const berhenti = (sinyal) => {
    console.log(`${sinyal} diterima — menutup server dan basis data…`);
    setTimeout(() => process.exit(1), 8000).unref();
    app.tutup().then(() => process.exit(0));
  };
  process.on('SIGTERM', () => berhenti('SIGTERM'));
  process.on('SIGINT', () => berhenti('SIGINT'));
  process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));
}
