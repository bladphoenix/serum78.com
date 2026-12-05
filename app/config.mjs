// Konfigurasi aplikasi pendataan Serum78 — dibaca dari variabel lingkungan.
// Semua jalur dapat diganti lewat env agar aplikasi bisa diuji tanpa menyentuh public/ atau storage/.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

/** Akar proyek (folder yang berisi app/, public/, src/, storage/). */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function bacaVersi() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    return String(pkg.version || '0.0.0');
  } catch {
    return '0.0.0';
  }
}

export const VERSI = bacaVersi();

function angka(v, bawaan) {
  if (v === undefined || v === null || String(v).trim() === '') return bawaan;
  const n = Number(v);
  return Number.isFinite(n) ? n : bawaan;
}

function benarSalah(v, bawaan) {
  if (v === undefined || v === null || String(v).trim() === '') return bawaan;
  return !['0', 'false', 'no', 'tidak', 'off'].includes(String(v).trim().toLowerCase());
}

/**
 * Rahasia sesi: dari SESSION_SECRET, atau dari berkas secret.key (32 byte acak, mode 0600)
 * di folder penyimpanan. Berkas dibuat sekali bila belum ada.
 */
function muatRahasia(env, folderSimpan, produksi) {
  const dariEnv = env.SESSION_SECRET;
  if (dariEnv && dariEnv.trim()) {
    if (dariEnv.length < 32) {
      if (produksi) throw new Error('SESSION_SECRET terlalu pendek (minimal 32 karakter).');
      console.warn('[konfigurasi] SESSION_SECRET kurang dari 32 karakter — jangan dipakai di produksi.');
    }
    return Buffer.from(dariEnv, 'utf8');
  }
  const berkas = path.join(folderSimpan, 'secret.key');
  fs.mkdirSync(folderSimpan, { recursive: true, mode: 0o700 });
  try {
    fs.writeFileSync(berkas, crypto.randomBytes(32), { mode: 0o600, flag: 'wx' });
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
  }
  const isi = fs.readFileSync(berkas);
  if (isi.length < 32) throw new Error(`${berkas} rusak (kurang dari 32 byte). Hapus berkas itu agar dibuat ulang.`);
  return isi;
}

/**
 * Bangun objek konfigurasi. `timpa` dipakai uji untuk mengganti nilai tertentu
 * (mis. jendela batas laju, cache API) tanpa variabel lingkungan.
 */
export function bacaKonfigurasi(env = process.env, timpa = {}) {
  const nodeEnv = env.NODE_ENV || 'development';
  const produksi = nodeEnv === 'production';
  const dbPath = path.resolve(env.DB_PATH || path.join(ROOT, 'storage', 'serum78.db'));
  const folderSimpan = path.dirname(dbPath);
  const baseUrl = String(env.BASE_URL || 'https://serum78.com').trim().replace(/\/+$/, '');
  let baseHost = '';
  try { baseHost = new URL(baseUrl).host.toLowerCase(); } catch { throw new Error(`BASE_URL tidak valid: ${baseUrl}`); }

  const k = {
    root: ROOT,
    versi: VERSI,
    nodeEnv,
    produksi,
    host: env.HOST || '127.0.0.1',
    port: angka(env.PORT, 3078),
    dbPath,
    folderSimpan,
    baseUrl,
    baseHost,
    registrasiTerbuka: benarSalah(env.REGISTRATION_OPEN, true),
    publicDir: path.resolve(env.PUBLIC_DIR || path.join(ROOT, 'public')),
    shellPath: path.resolve(env.SHELL_PATH || path.join(ROOT, 'app', 'views', 'shell.html')),
    // auto = Secure bila X-Forwarded-Proto: https (dari proksi tepercaya); 1 = selalu; 0 = tidak pernah.
    cookieSecure: String(env.COOKIE_SECURE || 'auto').toLowerCase(),
    // Sajikan /assets/* dan /data/* dari PUBLIC_DIR (hanya mode dev, bawaan aktif di luar produksi).
    sajikanStatis: benarSalah(env.SERVE_STATIC, !produksi),
    logPermintaan: benarSalah(env.LOG_REQUESTS, true),
    maksBadan: 100 * 1024,
    sesiHari: 30,
    cacheApiMs: 10 * 60 * 1000,
    batas: {
      masukIpEmail: { maks: 5, jendelaMs: 15 * 60 * 1000 },
      masukIp: { maks: 30, jendelaMs: 15 * 60 * 1000 },
      daftarIp: { maks: 5, jendelaMs: 60 * 60 * 1000 },
      sandiPengguna: { maks: 10, jendelaMs: 60 * 60 * 1000 },
      // Pendataan petani: pembuatan petani dan bidang lahannya per pengguna per jam.
      petaniPengguna: { maks: 120, jendelaMs: 60 * 60 * 1000 },
      lahanPetaniPengguna: { maks: 360, jendelaMs: 60 * 60 * 1000 }
    },
    ...timpa
  };
  if (!timpa.rahasia) k.rahasia = muatRahasia(env, folderSimpan, produksi);
  return k;
}
