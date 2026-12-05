// Panel admin dan CLI (buat-admin, reset-sandi, daftar-pengguna, cadangkan, migrasi).
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { mulaiServer, Klien, penggunaBaru, buatLahan, teksPolos } from './bantu.mjs';
import { ROOT } from '../config.mjs';

let s;
let admin;
let biasa;

function cli(...arg) {
  const r = spawnSync(process.execPath, ['--no-warnings=ExperimentalWarning', path.join(ROOT, 'app', 'cli.mjs'), ...arg], {
    env: { ...process.env, DB_PATH: s.konfig.dbPath, SESSION_SECRET: '' }, cwd: ROOT, encoding: 'utf8'
  });
  return { kode: r.status, keluar: r.stdout, galat: r.stderr };
}

async function masuk(email, sandi, ip) {
  const k = new Klien(s.base, { ip });
  const r = await k.kirim('/aplikasi/masuk', null, { email, sandi });
  return { k, r };
}

describe('admin & CLI', () => {
  before(async () => {
    s = await mulaiServer();
    biasa = await penggunaBaru(s.base, { email: 'warga@contoh.id', sandi: 'sandi-warga-123', nama: 'Warga Biasa', ip: '10.50.0.1' });
    await buatLahan(biasa, { nama: 'Ladang Warga' });
  });
  after(async () => { await s.tutup(); });

  test('CLI buat-admin: membuat admin dengan sandi acak sekali tampil', async () => {
    const r = cli('buat-admin', '--email', 'Admin@Contoh.id', '--nama', 'Admin Uji');
    assert.equal(r.kode, 0, r.galat);
    const m = /Sandi sementara \(hanya ditampilkan sekali\): (\S+)/.exec(r.keluar);
    assert.ok(m, r.keluar);
    const p = s.db.get('SELECT peran, wajib_ganti_sandi, hash_sandi FROM pengguna WHERE email = ?', 'admin@contoh.id');
    assert.deepEqual([p.peran, p.wajib_ganti_sandi], ['admin', 1]);
    assert.ok(!p.hash_sandi.includes(m[1]));
    const { k, r: rm } = await masuk('admin@contoh.id', m[1], '10.50.0.2');
    assert.equal(rm.status, 303);
    admin = k;
    const dasbor = await admin.get('/aplikasi/');
    assert.match(teksPolos(dasbor.teks), /sandi sementara/);
    assert.match(dasbor.teks, /href="\/aplikasi\/admin"/, 'menu admin tampil');
    // Pengguna yang sudah ada dinaikkan tanpa mengubah sandi.
    const naik = cli('buat-admin', '--email', 'warga@contoh.id', '--nama', 'apa saja');
    assert.equal(naik.kode, 0);
    assert.match(naik.keluar, /dinaikkan menjadi admin/);
    assert.equal(s.db.nilai('SELECT peran FROM pengguna WHERE email = ?', 'warga@contoh.id'), 'admin');
    s.db.run("UPDATE pengguna SET peran = 'pengguna' WHERE email = ?", 'warga@contoh.id');
    assert.equal(cli('buat-admin', '--email', 'bukan-email', '--nama', 'X').kode, 1);
    assert.equal(cli('buat-admin', '--email', 'baru@contoh.id').kode, 1, 'nama wajib untuk admin baru');
  });

  test('admin: statistik, cari pengguna, detail', async () => {
    const st = await admin.get('/aplikasi/admin');
    assert.equal(st.status, 200);
    assert.match(teksPolos(st.teks), /pengguna/);
    const cari = await admin.get('/aplikasi/admin/pengguna?q=warga');
    assert.equal(cari.status, 200);
    assert.ok(cari.teks.includes('warga@contoh.id'));
    assert.ok(!cari.teks.includes('admin@contoh.id'));
    const like = await admin.get('/aplikasi/admin/pengguna?q=%25');
    assert.ok(!like.teks.includes('warga@contoh.id'), 'karakter % di-escape dalam LIKE');
    const uid = s.db.nilai('SELECT id FROM pengguna WHERE email = ?', 'warga@contoh.id');
    const d = await admin.get(`/aplikasi/admin/pengguna/${uid}`);
    assert.equal(d.status, 200);
    assert.ok(d.teks.includes('Ladang Warga'), 'admin dapat melihat lahan lewat rute admin');
    assert.equal((await admin.get('/aplikasi/admin/pengguna/99999')).status, 404);
    // Rute data biasa tetap memeriksa kepemilikan, termasuk untuk admin.
    const lahanWarga = s.db.nilai('SELECT id FROM lahan WHERE pengguna_id = ?', uid);
    assert.equal((await admin.get(`/aplikasi/lahan/${lahanWarga}`)).status, 404);
  });

  test('admin: nonaktifkan/aktifkan, ubah peran, lindungi admin terakhir', async () => {
    const uid = s.db.nilai('SELECT id FROM pengguna WHERE email = ?', 'warga@contoh.id');
    const idAdmin = s.db.nilai('SELECT id FROM pengguna WHERE email = ?', 'admin@contoh.id');
    const token = await admin.csrf('/aplikasi/admin');
    const non = await admin.post(`/aplikasi/admin/pengguna/${uid}/aktif`, { _csrf: token, aktif: '0' });
    assert.equal(non.status, 303);
    assert.equal(s.db.nilai('SELECT aktif FROM pengguna WHERE id = ?', uid), 0);
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM sesi WHERE pengguna_id = ?', uid), 0, 'sesi dikeluarkan');
    assert.equal((await biasa.get('/aplikasi/lahan')).status, 302);
    assert.equal((await masuk('warga@contoh.id', 'sandi-warga-123', '10.50.0.3')).r.status, 403);
    await admin.post(`/aplikasi/admin/pengguna/${uid}/aktif`, { _csrf: token, aktif: '1' });
    const kembali = await masuk('warga@contoh.id', 'sandi-warga-123', '10.50.0.4');
    assert.equal(kembali.r.status, 303);
    biasa = kembali.k;
    // Tidak bisa menonaktifkan diri sendiri / menurunkan admin terakhir.
    await admin.post(`/aplikasi/admin/pengguna/${idAdmin}/aktif`, { _csrf: token, aktif: '0' });
    assert.equal(s.db.nilai('SELECT aktif FROM pengguna WHERE id = ?', idAdmin), 1);
    await admin.post(`/aplikasi/admin/pengguna/${idAdmin}/peran`, { _csrf: token, peran: 'pengguna' });
    assert.equal(s.db.nilai('SELECT peran FROM pengguna WHERE id = ?', idAdmin), 'admin');
    // Naikkan warga menjadi admin lalu turunkan lagi.
    assert.equal((await admin.post(`/aplikasi/admin/pengguna/${uid}/peran`, { _csrf: token, peran: 'admin' })).status, 303);
    assert.equal((await biasa.get('/aplikasi/admin')).status, 200);
    await admin.post(`/aplikasi/admin/pengguna/${uid}/peran`, { _csrf: token, peran: 'pengguna' });
    assert.equal((await biasa.get('/aplikasi/admin')).status, 403);
    assert.equal((await admin.post(`/aplikasi/admin/pengguna/${uid}/peran`, { _csrf: token, peran: 'dewa' })).status, 400);
    assert.equal((await admin.post(`/aplikasi/admin/pengguna/${uid}/aktif`, { aktif: '0' })).status, 403, 'tanpa CSRF');
  });

  test('admin: reset sandi menampilkan sandi sementara sekali', async () => {
    const uid = s.db.nilai('SELECT id FROM pengguna WHERE email = ?', 'warga@contoh.id');
    const token = await admin.csrf('/aplikasi/admin');
    const r = await admin.post(`/aplikasi/admin/pengguna/${uid}/reset-sandi`, { _csrf: token });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const m = /<p class="kode-sandi"><code>([^<]+)<\/code>/.exec(r.teks);
    assert.ok(m, 'sandi sementara tampil');
    const lagi = await admin.get(`/aplikasi/admin/pengguna/${uid}`);
    assert.ok(!lagi.teks.includes(m[1]), 'tidak tampil lagi');
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM log_audit WHERE aksi = ? AND objek_id = ?', 'admin-reset-sandi', uid), 1);
    assert.ok(!JSON.stringify(s.db.all('SELECT * FROM log_audit')).includes(m[1]), 'sandi tidak masuk log');
    assert.equal((await biasa.get('/aplikasi/lahan')).status, 302, 'sesi pengguna dikeluarkan');
    assert.equal((await masuk('warga@contoh.id', 'sandi-warga-123', '10.50.0.5')).r.status, 422);
    const baru = await masuk('warga@contoh.id', m[1], '10.50.0.6');
    assert.equal(baru.r.status, 303);
    assert.equal(s.db.nilai('SELECT wajib_ganti_sandi FROM pengguna WHERE id = ?', uid), 1);
    biasa = baru.k;
  });

  test('admin: ekspor semua tabel tanpa hash sandi', async () => {
    const r = await admin.get('/aplikasi/admin/ekspor/pengguna.csv');
    assert.equal(r.status, 200);
    assert.ok(r.teks.includes('warga@contoh.id'));
    assert.ok(!r.teks.includes('hash_sandi') && !r.teks.includes('scrypt$'));
    for (const t of ['lahan', 'uji-tanah', 'musim', 'kegiatan', 'opt', 'panen', 'log-audit']) assert.equal((await admin.get(`/aplikasi/admin/ekspor/${t}.csv`)).status, 200, t);
    assert.ok((await admin.get('/aplikasi/admin/ekspor/lahan.csv')).teks.includes('Ladang Warga'));
    assert.equal((await admin.get('/aplikasi/admin/ekspor/sesi.csv')).status, 404);
    assert.equal((await admin.get('/aplikasi/admin/ekspor/batas-laju.csv')).status, 404);
  });

  test('CLI: reset-sandi, daftar-pengguna, cadangkan, migrasi, galat', async () => {
    const rs = cli('reset-sandi', '--email', 'warga@contoh.id');
    assert.equal(rs.kode, 0, rs.galat);
    const m = /Sandi sementara \(hanya ditampilkan sekali\): (\S+)/.exec(rs.keluar);
    assert.ok(m);
    assert.equal((await biasa.get('/aplikasi/lahan')).status, 302, 'sesi dikeluarkan');
    assert.equal((await masuk('warga@contoh.id', m[1], '10.50.0.7')).r.status, 303);
    assert.equal(cli('reset-sandi', '--email', 'tidak-ada@contoh.id').kode, 1);
    const dp = cli('daftar-pengguna');
    assert.equal(dp.kode, 0);
    assert.match(dp.keluar, /warga@contoh\.id/);
    assert.match(dp.keluar, /admin@contoh\.id/);
    assert.doesNotMatch(dp.keluar, /scrypt/);
    const ke = path.join(s.dir, 'cadangan', 'salinan.db');
    const c1 = cli('cadangkan', '--ke', ke);
    assert.equal(c1.kode, 0, c1.galat);
    const salinan = new DatabaseSync(ke);
    try {
      assert.equal(salinan.prepare('SELECT COUNT(*) AS n FROM pengguna').get().n, s.db.nilai('SELECT COUNT(*) FROM pengguna'));
    } finally { salinan.close(); }
    assert.equal(cli('cadangkan', '--ke', ke).kode, 1, 'tujuan sudah ada');
    assert.equal(cli('cadangkan').kode, 1);
    const mg = cli('migrasi');
    assert.equal(mg.kode, 0);
    assert.match(mg.keluar, /Skema sudah terbaru/);
    assert.equal(cli('perintah-ngawur').kode, 1);
    assert.equal(cli().kode, 1);
    assert.ok(fs.existsSync(ke));
  });
});
