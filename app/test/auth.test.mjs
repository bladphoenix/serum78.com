// Daftar, masuk, keluar, sandi salah, batas laju, honeypot, pendaftaran ditutup, sesi & cookie.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mulaiServer, Klien, penggunaBaru, ambilCsrf, teksPolos } from './bantu.mjs';

let s;
describe('autentikasi: daftar, masuk, keluar, batas laju', () => {
  before(async () => { s = await mulaiServer(); });
  after(async () => { await s.tutup(); });

  async function masuk(k, email, sandi, lanjut) {
    return k.kirim('/aplikasi/masuk', '/aplikasi/masuk', { email, sandi, ...(lanjut ? { lanjut } : {}) });
  }

  test('daftar → otomatis masuk → dasbor; keluar menghapus sesi', async () => {
    const k = new Klien(s.base, { ip: '10.1.0.1' });
    const form = await k.get('/aplikasi/daftar');
    assert.equal(form.status, 200);
    assert.ok(k.cookies.has('s78_csrf'), 'cookie CSRF tamu dipasang');
    assert.match(form.teks, /38|Papua Pegunungan/);
    const r = await k.post('/aplikasi/daftar', {
      _csrf: ambilCsrf(form.teks), nama: 'Siti Aminah', email: 'Siti@Contoh.ID', sandi: 'kacang-panjang-9', sandi_ulang: 'kacang-panjang-9',
      profesi: 'penyuluh', provinsi: 'Jawa Timur', setuju: '1', website: ''
    });
    assert.equal(r.status, 303);
    assert.equal(r.lokasi, '/aplikasi/');
    const sc = r.headers.getSetCookie().find((x) => x.startsWith('s78_sesi='));
    assert.ok(sc, 'cookie sesi dipasang');
    assert.match(sc, /HttpOnly/);
    assert.match(sc, /SameSite=Lax/);
    assert.match(sc, /Path=\//);
    assert.doesNotMatch(sc, /Secure/, 'tanpa X-Forwarded-Proto https tidak Secure');
    const idSesi = k.cookies.get('s78_sesi');
    assert.match(idSesi, /^[A-Za-z0-9_-]{43}$/);
    const baris = s.db.all('SELECT id_hash FROM sesi');
    assert.ok(baris.every((b) => b.id_hash !== idSesi), 'DB tidak menyimpan id sesi mentah');
    assert.ok(baris.some((b) => b.id_hash === crypto.createHash('sha256').update(idSesi).digest('base64url')), 'DB menyimpan SHA-256 id');
    const p = s.db.get('SELECT email, hash_sandi, profesi FROM pengguna WHERE email = ?', 'siti@contoh.id');
    assert.equal(p.email, 'siti@contoh.id', 'email disimpan huruf kecil');
    assert.match(p.hash_sandi, /^scrypt\$16384\$8\$1\$/);
    const dasbor = await k.get('/aplikasi/');
    assert.equal(dasbor.status, 200);
    assert.match(dasbor.teks, /Selamat datang, Siti Aminah/);
    assert.match(dasbor.teks, /Tambah lahan pertama Anda/);
    assert.equal(dasbor.headers.get('cache-control'), 'no-store');

    const csrf = ambilCsrf(dasbor.teks);
    const jumlahSebelum = s.db.nilai('SELECT COUNT(*) FROM sesi');
    const kel = await k.post('/aplikasi/keluar', { _csrf: csrf });
    assert.equal(kel.status, 303);
    assert.ok(kel.headers.getSetCookie().some((x) => /^s78_sesi=;/.test(x) && /Max-Age=0/.test(x)), 'cookie sesi dikosongkan');
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM sesi'), jumlahSebelum - 1, 'baris sesi dihapus');
    // Memakai id sesi lama setelah keluar → dianggap tamu.
    const lama = new Klien(s.base);
    lama.cookies.set('s78_sesi', idSesi);
    const r2 = await lama.get('/aplikasi/lahan');
    assert.equal(r2.status, 302);
    assert.match(r2.lokasi, /^\/aplikasi\/masuk\?lanjut=%2Faplikasi%2Flahan/);
  });

  test('masuk: sandi salah ditolak, sandi benar → sesi baru (id diganti) dan lanjut= internal', async () => {
    const k = await penggunaBaru(s.base, { email: 'budi@contoh.id', sandi: 'sawah-subur-2026', ip: '10.2.0.1' });
    const idLama = k.cookies.get('s78_sesi');
    const t = new Klien(s.base, { ip: '10.2.0.2' });
    const salah = await masuk(t, 'budi@contoh.id', 'sandi-keliru-999');
    assert.equal(salah.status, 422);
    assert.match(salah.teks, /Email atau sandi salah/);
    assert.equal(t.cookies.has('s78_sesi'), false);
    const takAda = await masuk(t, 'tidak-ada@contoh.id', 'sandi-keliru-999');
    assert.equal(takAda.status, 422);
    assert.match(takAda.teks, /Email atau sandi salah/, 'pesan sama untuk email tak terdaftar (tidak membocorkan)');
    const benar = await masuk(t, 'BUDI@contoh.id', 'sawah-subur-2026', '/aplikasi/lahan?x=1');
    assert.equal(benar.status, 303);
    assert.equal(benar.lokasi, '/aplikasi/lahan?x=1');
    assert.notEqual(t.cookies.get('s78_sesi'), idLama);
    const jahat = await masuk(new Klien(s.base, { ip: '10.2.0.3' }), 'budi@contoh.id', 'sawah-subur-2026', 'https://jahat.example/');
    assert.equal(jahat.lokasi, '/aplikasi/');
    // Pengguna yang sudah masuk lalu masuk lagi di peramban yang sama mendapat id sesi baru.
    const ulang = new Klien(s.base, { ip: '10.2.0.4' });
    await masuk(ulang, 'budi@contoh.id', 'sawah-subur-2026');
    const id1 = ulang.cookies.get('s78_sesi');
    ulang.cookies.delete('s78_sesi');
    await masuk(ulang, 'budi@contoh.id', 'sawah-subur-2026');
    assert.notEqual(ulang.cookies.get('s78_sesi'), id1);
  });

  test('batas laju masuk: ≤ 5 gagal per 15 menit per (IP+email)', async () => {
    await penggunaBaru(s.base, { email: 'korban@contoh.id', sandi: 'sandi-korban-123', ip: '10.3.0.1' });
    const penyerang = new Klien(s.base, { ip: '10.3.0.99' });
    for (let i = 0; i < 5; i++) assert.equal((await masuk(penyerang, 'korban@contoh.id', `tebakan-${i}-xx`)).status, 422);
    const ke6 = await masuk(penyerang, 'korban@contoh.id', 'sandi-korban-123');
    assert.equal(ke6.status, 429, 'percobaan ke-6 ditahan walau sandi benar');
    assert.ok(Number(ke6.headers.get('retry-after')) > 0);
    assert.match(ke6.teks, /Terlalu banyak percobaan/);
    // IP lain tidak terpengaruh.
    const lain = new Klien(s.base, { ip: '10.3.0.100' });
    assert.equal((await masuk(lain, 'korban@contoh.id', 'sandi-korban-123')).status, 303);
  });

  test('batas laju masuk: ≤ 30 gagal per 15 menit per IP (banyak email)', async () => {
    const ip = '10.4.0.1';
    const k = new Klien(s.base, { ip });
    const token = ambilCsrf((await k.get('/aplikasi/masuk')).teks);
    for (let i = 0; i < 30; i++) {
      const r = await k.post('/aplikasi/masuk', { _csrf: token, email: `acak${i}@contoh.id`, sandi: 'salah-salah-1' });
      assert.equal(r.status, 422, `percobaan ${i + 1}`);
    }
    const r = await k.post('/aplikasi/masuk', { _csrf: token, email: 'acak-baru@contoh.id', sandi: 'salah-salah-1' });
    assert.equal(r.status, 429);
  });

  test('daftar: honeypot, email ganda, validasi, batas 5 per jam per IP', async () => {
    const k = new Klien(s.base, { ip: '10.5.0.1' });
    const data = (email, lain = {}) => ({ nama: 'Uji Daftar', email, sandi: 'sandi-panjang-1', sandi_ulang: 'sandi-panjang-1', profesi: 'petani', provinsi: 'Bali', setuju: '1', website: '', ...lain });
    const bot = await k.kirim('/aplikasi/daftar', null, data('bot@contoh.id', { website: 'http://spam.example' }));
    assert.equal(bot.status, 400);
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM pengguna WHERE email = ?', 'bot@contoh.id'), 0);
    const tidakSama = await k.kirim('/aplikasi/daftar', null, data('a1@contoh.id', { sandi_ulang: 'beda-sandi-1' }));
    assert.equal(tidakSama.status, 422);
    assert.match(tidakSama.teks, /Ulangan sandi tidak sama/);
    assert.match(tidakSama.teks, /value="a1@contoh.id"/, 'isian diisi ulang');
    assert.doesNotMatch(tidakSama.teks, /sandi-panjang-1/, 'sandi tidak pernah diisi ulang');
    const pendek = await k.kirim('/aplikasi/daftar', null, data('a2@contoh.id', { sandi: 'pendek', sandi_ulang: 'pendek' }));
    assert.match(pendek.teks, /minimal 8 karakter/);
    const tanpaSetuju = await k.kirim('/aplikasi/daftar', null, data('a3@contoh.id', { setuju: '' }));
    assert.match(tanpaSetuju.teks, /persetujuan/i);
    const provSalah = await k.kirim('/aplikasi/daftar', null, data('a4@contoh.id', { provinsi: 'Atlantis' }));
    assert.match(provSalah.teks, /provinsi tidak valid/i);
    // Kejadian tercatat: honeypot (1). Tambah 3 pendaftaran sukses + 1 email ganda = 5.
    for (const e of ['ok1@contoh.id', 'ok2@contoh.id', 'ok3@contoh.id']) {
      const kk = new Klien(s.base, { ip: '10.5.0.1' });
      assert.equal((await kk.kirim('/aplikasi/daftar', null, data(e))).status, 303);
    }
    const ganda = await new Klien(s.base, { ip: '10.5.0.1' }).kirim('/aplikasi/daftar', null, data('ok1@contoh.id'));
    assert.equal(ganda.status, 422);
    assert.match(ganda.teks, /sudah terdaftar/);
    const ke6 = await new Klien(s.base, { ip: '10.5.0.1' }).kirim('/aplikasi/daftar', null, data('ok9@contoh.id'));
    assert.equal(ke6.status, 429);
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM pengguna WHERE email = ?', 'ok9@contoh.id'), 0);
  });

  test('ganti sandi: butuh sandi lama, batas 10 per jam, sesi lain dikeluarkan', async () => {
    const k = await penggunaBaru(s.base, { email: 'ganti@contoh.id', sandi: 'sandi-lama-123', ip: '10.6.0.1' });
    const lain = new Klien(s.base, { ip: '10.6.0.2' });
    await masuk(lain, 'ganti@contoh.id', 'sandi-lama-123');
    const salah = await k.kirim('/aplikasi/akun', '/aplikasi/akun/sandi', { sandi_lama: 'bukan-ini-123', sandi_baru: 'sandi-baru-456', sandi_ulang: 'sandi-baru-456' });
    assert.equal(salah.status, 422);
    assert.match(salah.teks, /Sandi lama salah/);
    const ok = await k.kirim('/aplikasi/akun', '/aplikasi/akun/sandi', { sandi_lama: 'sandi-lama-123', sandi_baru: 'sandi-baru-456', sandi_ulang: 'sandi-baru-456' });
    assert.equal(ok.status, 303);
    assert.equal((await k.get('/aplikasi/akun')).status, 200, 'sesi sendiri tetap');
    assert.equal((await lain.get('/aplikasi/akun')).status, 302, 'sesi perangkat lain dikeluarkan');
    assert.equal((await masuk(new Klien(s.base, { ip: '10.6.0.3' }), 'ganti@contoh.id', 'sandi-lama-123')).status, 422);
    assert.equal((await masuk(new Klien(s.base, { ip: '10.6.0.4' }), 'ganti@contoh.id', 'sandi-baru-456')).status, 303);
    // 2 percobaan sudah tercatat; 8 lagi masih boleh, ke-11 ditahan.
    for (let i = 0; i < 8; i++) {
      const r = await k.kirim('/aplikasi/akun', '/aplikasi/akun/sandi', { sandi_lama: 'tebak-tebak-' + i, sandi_baru: 'apa-saja-789', sandi_ulang: 'apa-saja-789' });
      assert.equal(r.status, 422);
    }
    const r = await k.kirim('/aplikasi/akun', '/aplikasi/akun/sandi', { sandi_lama: 'sandi-baru-456', sandi_baru: 'apa-saja-789', sandi_ulang: 'apa-saja-789' });
    assert.equal(r.status, 429);
    assert.match(teksPolos(r.teks), /Terlalu banyak percobaan ganti sandi/);
  });

  test('pendaftaran ditutup (REGISTRATION_OPEN=false)', async () => {
    const s2 = await mulaiServer({}, { REGISTRATION_OPEN: 'false' });
    try {
      const k = new Klien(s2.base);
      const g = await k.get('/aplikasi/daftar');
      assert.equal(g.status, 403);
      assert.match(g.teks, /Pendaftaran ditutup/);
      const token = ambilCsrf((await k.get('/aplikasi/masuk')).teks);
      const p = await k.post('/aplikasi/daftar', { _csrf: token, nama: 'X', email: 'x@contoh.id', sandi: 'sandi-panjang-1', sandi_ulang: 'sandi-panjang-1', profesi: 'petani', provinsi: 'Bali', setuju: '1' });
      assert.equal(p.status, 403);
      assert.equal(s2.db.nilai('SELECT COUNT(*) FROM pengguna'), 0);
    } finally {
      await s2.tutup();
    }
  });

  test('cookie Secure bila X-Forwarded-Proto: https dari proksi lokal', async () => {
    const k = new Klien(s.base, { ip: '10.7.0.1' });
    const form = await k.get('/aplikasi/daftar', { headers: { 'x-forwarded-proto': 'https' } });
    assert.ok(form.headers.getSetCookie().some((x) => x.startsWith('s78_csrf=') && /Secure/.test(x)));
    const r = await k.post('/aplikasi/daftar', { _csrf: ambilCsrf(form.teks), nama: 'Aman', email: 'aman@contoh.id', sandi: 'sandi-panjang-1', sandi_ulang: 'sandi-panjang-1', profesi: 'petani', provinsi: 'Bali', setuju: '1' }, { headers: { 'x-forwarded-proto': 'https' } });
    assert.equal(r.status, 303);
    assert.ok(r.headers.getSetCookie().some((x) => x.startsWith('s78_sesi=') && /Secure/.test(x) && /HttpOnly/.test(x)));
  });

  test('pengguna nonaktif tidak bisa masuk dan sesinya tidak berlaku', async () => {
    const k = await penggunaBaru(s.base, { email: 'nonaktif@contoh.id', sandi: 'sandi-nonaktif-1', ip: '10.8.0.1' });
    s.db.run('UPDATE pengguna SET aktif = 0 WHERE email = ?', 'nonaktif@contoh.id');
    assert.equal((await k.get('/aplikasi/lahan')).status, 302);
    const r = await masuk(new Klien(s.base, { ip: '10.8.0.2' }), 'nonaktif@contoh.id', 'sandi-nonaktif-1');
    assert.equal(r.status, 403);
    assert.match(r.teks, /dinonaktifkan/);
  });
});
