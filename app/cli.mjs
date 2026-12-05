#!/usr/bin/env node
// CLI pengelolaan aplikasi Serum78.
//   node --no-warnings=ExperimentalWarning app/cli.mjs <perintah> [opsi]
// Perintah:
//   buat-admin --email <e> --nama <n>   buat admin baru (sandi acak dicetak sekali) atau naikkan peran pengguna lama
//   reset-sandi --email <e>             atur ulang sandi (sandi acak dicetak sekali), keluarkan semua sesi
//   daftar-pengguna                     tampilkan semua pengguna
//   cadangkan --ke <berkas.db>          salin basis data dengan VACUUM INTO (berkas tujuan tidak boleh ada)
//   migrasi                             terapkan migrasi skema yang belum dijalankan
// Basis data: DB_PATH (bawaan storage/serum78.db). Keluar dengan kode ≠ 0 bila gagal.
import fs from 'node:fs';
import path from 'node:path';
import { bacaKonfigurasi } from './config.mjs';
import { bukaDb, catatAudit, sekarang } from './lib/db.mjs';
import { hashSandi, sandiAcak } from './lib/auth.mjs';
import { hapusSemuaSesi } from './lib/sesi.mjs';
import { validasi } from './lib/validasi.mjs';

class GalatCli extends Error {}

function bacaArg(argv) {
  const [perintah, ...sisa] = argv;
  const opsi = {};
  for (let i = 0; i < sisa.length; i++) {
    const a = sisa[i];
    if (!a.startsWith('--')) throw new GalatCli(`Argumen tidak dikenal: ${a}`);
    const eq = a.indexOf('=');
    if (eq > 0) opsi[a.slice(2, eq)] = a.slice(eq + 1);
    else {
      const nilai = sisa[i + 1];
      if (nilai === undefined || nilai.startsWith('--')) throw new GalatCli(`Opsi ${a} butuh nilai.`);
      opsi[a.slice(2)] = nilai;
      i++;
    }
  }
  return { perintah, opsi };
}

function wajibEmail(opsi) {
  const h = validasi({ email: { tipe: 'email', label: 'Email', wajib: true } }, { email: opsi.email });
  if (!h.sah) throw new GalatCli(`--email: ${h.galat.email}`);
  return h.nilai.email;
}

const BANTUAN = `Penggunaan: node --no-warnings=ExperimentalWarning app/cli.mjs <perintah> [opsi]

  buat-admin --email <e> --nama <n>   Buat admin (sandi acak dicetak sekali) atau naikkan peran pengguna yang ada
  reset-sandi --email <e>             Atur ulang sandi pengguna (sandi acak dicetak sekali)
  daftar-pengguna                     Tampilkan semua pengguna
  cadangkan --ke <berkas.db>          Cadangkan basis data (VACUUM INTO)
  migrasi                             Terapkan migrasi skema

Basis data diambil dari DB_PATH (bawaan storage/serum78.db).`;

async function jalankan(argv) {
  const { perintah, opsi } = bacaArg(argv);
  if (!perintah || perintah === 'bantuan' || perintah === '--help' || perintah === '-h') {
    console.log(BANTUAN);
    return perintah ? 0 : 1;
  }
  // CLI tidak membutuhkan rahasia sesi; jangan membuat secret.key.
  const konfig = bacaKonfigurasi(process.env, { rahasia: Buffer.alloc(32) });

  if (perintah === 'migrasi') {
    const db = bukaDb(konfig.dbPath, { migrasi: false });
    try {
      const v0 = db.versiSkema();
      const diterapkan = db.migrasi();
      console.log(diterapkan.length ? `Migrasi diterapkan: ${diterapkan.join(', ')} (versi ${v0} → ${db.versiSkema()}).` : `Skema sudah terbaru (versi ${v0}).`);
    } finally { db.close(); }
    return 0;
  }

  // Cadangan tidak boleh membuat basis data kosong (DatabaseSync membuat berkas baru) atau memigrasi skema:
  // berkas wajib sudah ada dan dibuka tanpa migrasi, sehingga cadangan tetap bisa dibuat walau skemanya lebih baru.
  if (perintah === 'cadangkan' && !fs.existsSync(konfig.dbPath)) throw new GalatCli(`Basis data tidak ditemukan: ${konfig.dbPath}`);
  const db = bukaDb(konfig.dbPath, { migrasi: perintah !== 'cadangkan' });
  try {
    switch (perintah) {
      case 'buat-admin': {
        const email = wajibEmail(opsi);
        const ada = db.get('SELECT id, nama, peran FROM pengguna WHERE email = ?', email);
        if (ada) {
          if (ada.peran === 'admin') {
            console.log(`${email} sudah admin. Sandi tidak diubah (pakai reset-sandi bila perlu).`);
          } else {
            db.perbarui('pengguna', ada.id, { peran: 'admin', aktif: 1 });
            catatAudit(db, { aksi: 'cli-naikkan-admin', objek: 'pengguna', objekId: ada.id });
            console.log(`Peran ${email} dinaikkan menjadi admin. Sandi tidak diubah.`);
          }
          return 0;
        }
        const h = validasi({ nama: { tipe: 'teks', label: 'Nama', wajib: true, maks: 100 } }, { nama: opsi.nama });
        if (!h.sah) throw new GalatCli(`--nama: ${h.galat.nama}`);
        const sandi = sandiAcak(16);
        const id = db.sisip('pengguna', {
          email, nama: h.nilai.nama, hash_sandi: await hashSandi(sandi), peran: 'admin', profesi: 'lainnya', aktif: 1, wajib_ganti_sandi: 1
        });
        catatAudit(db, { penggunaId: id, aksi: 'cli-buat-admin', objek: 'pengguna', objekId: id });
        console.log(`Admin dibuat: ${email} (id ${id}).`);
        console.log(`Sandi sementara (hanya ditampilkan sekali): ${sandi}`);
        console.log('Masuk di /aplikasi/masuk lalu segera ganti sandi di menu Akun.');
        return 0;
      }
      case 'reset-sandi': {
        const email = wajibEmail(opsi);
        const p = db.get('SELECT id FROM pengguna WHERE email = ?', email);
        if (!p) throw new GalatCli(`Pengguna ${email} tidak ditemukan.`);
        const sandi = sandiAcak(16);
        const hash = await hashSandi(sandi);
        db.tx(() => {
          db.perbarui('pengguna', p.id, { hash_sandi: hash, wajib_ganti_sandi: 1 });
          hapusSemuaSesi(db, p.id);
          // "_" dan "%" sah dalam alamat email; escape agar tidak menjadi wildcard LIKE.
          db.run("DELETE FROM batas_laju WHERE kunci LIKE ? ESCAPE '\\'", `masuk:%:${email.replace(/[\\%_]/g, (x) => '\\' + x)}`);
        });
        catatAudit(db, { aksi: 'cli-reset-sandi', objek: 'pengguna', objekId: p.id });
        console.log(`Sandi ${email} diatur ulang. Semua sesi dikeluarkan.`);
        console.log(`Sandi sementara (hanya ditampilkan sekali): ${sandi}`);
        return 0;
      }
      case 'daftar-pengguna': {
        const rows = db.all('SELECT id, email, nama, peran, aktif, dibuat, terakhir_masuk FROM pengguna ORDER BY id');
        if (!rows.length) { console.log('Belum ada pengguna.'); return 0; }
        const kolom = ['id', 'email', 'nama', 'peran', 'aktif', 'dibuat', 'terakhir_masuk'];
        const sel = (r, k) => (k === 'aktif' ? (r.aktif ? 'ya' : 'tidak') : String(r[k] ?? '-')).slice(0, 40);
        const lebar = kolom.map((k) => Math.max(k.length, ...rows.map((r) => sel(r, k).length)));
        console.log(kolom.map((k, i) => k.padEnd(lebar[i])).join('  '));
        console.log(lebar.map((l) => '-'.repeat(l)).join('  '));
        for (const r of rows) console.log(kolom.map((k, i) => sel(r, k).padEnd(lebar[i])).join('  '));
        console.log(`\n${rows.length} pengguna.`);
        return 0;
      }
      case 'cadangkan': {
        if (!opsi.ke) throw new GalatCli('Gunakan --ke <berkas.db>.');
        const tujuan = path.resolve(opsi.ke);
        if (tujuan === path.resolve(konfig.dbPath)) throw new GalatCli('Berkas tujuan tidak boleh sama dengan basis data aktif.');
        if (fs.existsSync(tujuan)) throw new GalatCli(`Berkas tujuan sudah ada: ${tujuan}`);
        fs.mkdirSync(path.dirname(tujuan), { recursive: true });
        db.run('VACUUM INTO ?', tujuan);
        try { fs.chmodSync(tujuan, 0o600); } catch { /* Windows */ }
        console.log(`Cadangan dibuat: ${tujuan} (${fs.statSync(tujuan).size} byte) pada ${sekarang()}.`);
        return 0;
      }
      default:
        throw new GalatCli(`Perintah tidak dikenal: ${perintah}\n\n${BANTUAN}`);
    }
  } finally {
    db.close();
  }
}

try {
  process.exitCode = await jalankan(process.argv.slice(2));
} catch (e) {
  console.error(e instanceof GalatCli ? `Galat: ${e.message}` : `Galat: ${e.stack || e.message}`);
  process.exitCode = 1;
}
