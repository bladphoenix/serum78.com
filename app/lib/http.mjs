// Konteks permintaan/tanggapan: IP klien, cookie, badan form, header keamanan, render halaman,
// pengalihan (PRG + flash), JSON, unduhan, dan berkas statis mode dev.
import fs from 'node:fs';
import path from 'node:path';
import { parseCookie, serialCookie, bukaFlash, bungkusFlash, COOKIE_FLASH } from './sesi.mjs';
import { COOKIE_CSRF_TAMU, buatTokenTamu, tokenTamuSah } from './csrf.mjs';
import { bingkaiAplikasi } from './tampilan.mjs';

export const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";

export const HEADER_KEAMANAN = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'geolocation=(self), camera=(), microphone=(), payment=()'
};

export class GalatHttp extends Error {
  constructor(status, pesan, opsi = {}) {
    super(pesan || `HTTP ${status}`);
    this.status = status;
    this.opsi = opsi;
  }
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const POLA_IP = /^[0-9a-fA-F:.]{2,45}$/;

/** IP klien: X-Real-IP hanya dipercaya bila koneksi datang dari loopback (nginx lokal). */
export function ipKlien(req) {
  const jauh = req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : '';
  if (LOOPBACK.has(jauh)) {
    const xr = req.headers['x-real-ip'];
    if (typeof xr === 'string' && POLA_IP.test(xr.trim())) return xr.trim();
  }
  return jauh.replace(/^::ffff:/, '') || '0.0.0.0';
}

/** HTTPS? Hanya dari X-Forwarded-Proto yang dikirim proksi loopback. */
export function lewatHttps(req) {
  const jauh = req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : '';
  if (!LOOPBACK.has(jauh)) return Boolean(req.socket && req.socket.encrypted);
  const xf = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return xf === 'https';
}

export class Konteks {
  constructor(app, req, res) {
    this.app = app;
    this.konfig = app.konfig;
    this.db = app.db;
    this.data = app.data;
    this.req = req;
    this.res = res;
    this.metode = req.method;
    let u;
    try { u = new URL(req.url, 'http://lokal'); } catch { u = new URL('http://lokal/'); this.urlRusak = true; }
    this.url = u;
    this.path = u.pathname;
    this.query = u.searchParams;
    this.ip = ipKlien(req);
    this.https = lewatHttps(req);
    this.cookies = parseCookie(req.headers.cookie);
    this.body = null;
    this.params = {};
    this.sesi = null;
    this.pengguna = null;
    this.setCookie = [];
    this.headerTambahan = {};
    this.flash = bukaFlash(app.kunciFlash, this.cookies[COOKIE_FLASH]);
    this.status = 0;
    this.terkirim = false;
  }

  get cookieAman() {
    const m = this.konfig.cookieSecure;
    if (m === '1' || m === 'true' || m === 'always') return true;
    if (m === '0' || m === 'false' || m === 'never') return false;
    return this.https;
  }

  aturCookie(nama, nilai, opsi = {}) {
    this.setCookie.push(serialCookie(nama, nilai, { secure: this.cookieAman, ...opsi }));
  }

  hapusCookie(nama, pathCookie = '/') {
    this.setCookie.push(serialCookie(nama, '', { maxAge: 0, path: pathCookie, secure: this.cookieAman }));
  }

  /** Token CSRF untuk form: token sesi bila masuk, selain itu token tamu (cookie double submit). */
  get csrf() {
    if (this.sesi) return this.sesi.csrf;
    return this.csrfTamu;
  }

  get csrfTamu() {
    if (!this._tokenTamu) {
      const ada = this.cookies[COOKIE_CSRF_TAMU];
      if (ada && tokenTamuSah(this.app.kunciCsrf, ada)) {
        this._tokenTamu = ada;
      } else {
        this._tokenTamu = buatTokenTamu(this.app.kunciCsrf);
        this.aturCookie(COOKIE_CSRF_TAMU, this._tokenTamu, { path: '/aplikasi' });
      }
    }
    return this._tokenTamu;
  }

  /** Baca badan application/x-www-form-urlencoded (≤ maksBadan). */
  async bacaBadan() {
    if (this.body) return this.body;
    const jenis = String(this.req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (jenis !== 'application/x-www-form-urlencoded') throw new GalatHttp(415, 'Jenis isi permintaan tidak didukung.');
    const maks = this.konfig.maksBadan;
    const panjang = Number(this.req.headers['content-length']);
    if (Number.isFinite(panjang) && panjang > maks) throw new GalatHttp(413, 'Data yang dikirim terlalu besar.');
    const potongan = [];
    let total = 0;
    for await (const ch of this.req) {
      total += ch.length;
      if (total > maks) throw new GalatHttp(413, 'Data yang dikirim terlalu besar.');
      potongan.push(ch);
    }
    this.body = new URLSearchParams(Buffer.concat(potongan).toString('utf8'));
    return this.body;
  }

  /** Tulis tanggapan akhir dengan header keamanan. */
  kirim(status, header, isi) {
    if (this.terkirim) return;
    this.terkirim = true;
    this.status = status;
    const h = { ...HEADER_KEAMANAN, ...this.headerTambahan, ...header };
    if (this.setCookie.length) h['Set-Cookie'] = this.setCookie;
    if (isi !== undefined && isi !== null && !h['Content-Length']) h['Content-Length'] = Buffer.byteLength(isi);
    this.res.writeHead(status, h);
    this.res.end(isi ?? undefined);
  }

  /** Dokumen HTML lengkap dari cangkang. */
  render(status, { judul, deskripsi, isi }) {
    if (this.cookies[COOKIE_FLASH]) this.hapusCookie(COOKIE_FLASH, '/aplikasi');
    const dok = this.app.cangkang.render({ judul, deskripsi, jalur: this.path, isi });
    this.kirim(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, dok);
  }

  /**
   * Halaman aplikasi bermenu (lihat bingkaiAplikasi). `judulDokumen` (opsional) menggantikan `judul` hanya di <title>,
   * mis. agar nama petani tampil sebagai judul halaman tetapi tidak masuk judul tab & riwayat peramban.
   */
  halaman({ status = 200, judul, judulDokumen, deskripsi, ...bingkai }) {
    this.render(status, { judul: judulDokumen || judul, deskripsi, isi: bingkaiAplikasi(this, { judul, ...bingkai }) });
  }

  /** Pengalihan (303 setelah POST) dengan flash opsional. Lokasi selalu jalur internal. */
  alihkan(lokasi, flash) {
    const tujuan = String(lokasi || '/aplikasi/');
    if (!tujuan.startsWith('/') || tujuan.startsWith('//') || tujuan.includes('\\')) throw new Error('Pengalihan tidak aman: ' + tujuan);
    if (flash) this.aturCookie(COOKIE_FLASH, bungkusFlash(this.app.kunciFlash, flash), { path: '/aplikasi', maxAge: 300 });
    this.kirim(this.metode === 'POST' ? 303 : 302, { Location: tujuan, 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' }, 'Dialihkan ke ' + tujuan);
  }

  json(status, obj, header = {}) {
    this.kirim(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...header }, JSON.stringify(obj));
  }

  unduh(namaBerkas, jenis, isi) {
    const aman = String(namaBerkas).replace(/[^a-zA-Z0-9._-]/g, '_');
    this.kirim(200, { 'Content-Type': jenis, 'Content-Disposition': `attachment; filename="${aman}"`, 'Cache-Control': 'no-store' }, isi);
  }

  teks(status, isi, header = {}) {
    this.kirim(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...header }, isi);
  }
}

// ------------------------------------------------------------------ berkas statis (mode dev)

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.xml': 'application/xml; charset=utf-8'
};

export function jalurStatis(p) {
  return p.startsWith('/assets/') || p.startsWith('/data/') || p === '/site.webmanifest';
}

/** Sajikan berkas di bawah publicDir dengan pencegahan path traversal. */
export function sajikanStatis(c) {
  let p;
  try { p = decodeURIComponent(c.path); } catch { throw new GalatHttp(400, 'Alamat tidak valid.'); }
  if (p.includes('\0') || p.includes('\\')) throw new GalatHttp(400, 'Alamat tidak valid.');
  const akar = path.resolve(c.konfig.publicDir);
  const target = path.resolve(akar, '.' + path.posix.normalize(p));
  if (!target.startsWith(akar + path.sep)) throw new GalatHttp(404, 'Berkas tidak ditemukan.');
  let st;
  try { st = fs.statSync(target); } catch { st = null; }
  if (!st || !st.isFile()) throw new GalatHttp(404, 'Berkas tidak ditemukan.');
  const isi = fs.readFileSync(target);
  c.kirim(200, { 'Content-Type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'Content-Length': isi.length }, isi);
}
