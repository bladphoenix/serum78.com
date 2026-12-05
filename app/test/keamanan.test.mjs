// CSRF, Origin, header keamanan, batas badan, jenis isi, XSS, rute admin, berkas statis.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mulaiServer, Klien, penggunaBaru, buatLahan, ambilCsrf } from './bantu.mjs';

let s;
let a;
describe('keamanan: CSRF, Origin, header, batas, XSS, admin', () => {
  before(async () => {
    s = await mulaiServer();
    a = await penggunaBaru(s.base, { email: 'aman-a@contoh.id', ip: '10.20.0.1' });
  });
  after(async () => { await s.tutup(); });

  const dataLahan = { nama: 'Lahan CSRF', luas_m2: '1000', luas_m2_satuan: 'm2', jenis_lahan: 'lahan-kering' };
  const jumlahLahan = () => s.db.nilai('SELECT COUNT(*) FROM lahan WHERE nama = ?', 'Lahan CSRF');

  test('CSRF: token hilang atau salah → 403, tidak ada perubahan', async () => {
    const hilang = await a.post('/aplikasi/lahan/baru', dataLahan);
    assert.equal(hilang.status, 403);
    assert.match(hilang.teks, /Formulir kedaluwarsa atau tidak sah/);
    const salah = await a.post('/aplikasi/lahan/baru', { ...dataLahan, _csrf: 'x'.repeat(43) });
    assert.equal(salah.status, 403);
    // Token sesi pengguna lain juga ditolak.
    const b = await penggunaBaru(s.base, { email: 'aman-b@contoh.id', ip: '10.20.0.2' });
    const tokenB = await b.csrf();
    assert.equal((await a.post('/aplikasi/lahan/baru', { ...dataLahan, _csrf: tokenB })).status, 403);
    // Token tamu tidak berlaku untuk pengguna masuk.
    const tamu = new Klien(s.base);
    const tokenTamu = ambilCsrf((await tamu.get('/aplikasi/masuk')).teks);
    assert.equal((await a.post('/aplikasi/lahan/baru', { ...dataLahan, _csrf: tokenTamu })).status, 403);
    assert.equal(jumlahLahan(), 0);
    const ok = await a.post('/aplikasi/lahan/baru', { ...dataLahan, _csrf: await a.csrf() });
    assert.equal(ok.status, 303);
    assert.equal(jumlahLahan(), 1);
  });

  test('CSRF tamu (double submit): cookie dan field harus sama dan bertanda tangan', async () => {
    const k = new Klien(s.base, { ip: '10.20.0.3' });
    const token = ambilCsrf((await k.get('/aplikasi/masuk')).teks);
    assert.equal(k.cookies.get('s78_csrf'), token);
    const data = { email: 'siapa@contoh.id', sandi: 'apa-saja-123' };
    assert.equal((await k.post('/aplikasi/masuk', data)).status, 403, 'field hilang');
    const tanpaCookie = new Klien(s.base, { ip: '10.20.0.4' });
    assert.equal((await tanpaCookie.post('/aplikasi/masuk', { ...data, _csrf: token })).status, 403, 'cookie hilang');
    const palsu = new Klien(s.base, { ip: '10.20.0.5' });
    palsu.cookies.set('s78_csrf', 'buatan.penyerang');
    assert.equal((await palsu.post('/aplikasi/masuk', { ...data, _csrf: 'buatan.penyerang' })).status, 403, 'cookie tanpa tanda tangan sah');
    assert.equal((await k.post('/aplikasi/masuk', { ...data, _csrf: token })).status, 422, 'token sah → lanjut ke pemeriksaan sandi');
  });

  test('Origin asing atau Sec-Fetch-Site cross-site → 403', async () => {
    const token = await a.csrf();
    const asing = await a.post('/aplikasi/lahan/baru', { ...dataLahan, _csrf: token }, { headers: { origin: 'https://jahat.example' } });
    assert.equal(asing.status, 403);
    assert.match(asing.teks, /Origin/);
    assert.equal((await a.post('/aplikasi/lahan/baru', { ...dataLahan, _csrf: token }, { headers: { origin: 'null' } })).status, 403);
    assert.equal((await a.post('/aplikasi/lahan/baru', { ...dataLahan, _csrf: token }, { headers: { 'sec-fetch-site': 'cross-site' } })).status, 403);
    const tamu = new Klien(s.base, { ip: '10.20.0.6' });
    const t = ambilCsrf((await tamu.get('/aplikasi/masuk')).teks);
    assert.equal((await tamu.post('/aplikasi/masuk', { _csrf: t, email: 'x@contoh.id', sandi: 'y-12345678' }, { headers: { origin: 'https://jahat.example' } })).status, 403);
    // Origin sama dengan host permintaan atau BASE_URL → diterima.
    const host = new URL(s.base).host;
    assert.equal((await a.post('/aplikasi/lahan/baru', { ...dataLahan, _csrf: token }, { headers: { origin: `http://${host}` } })).status, 303);
    assert.equal((await a.post('/aplikasi/lahan/baru', { ...dataLahan, _csrf: token }, { headers: { origin: 'https://serum78.com' } })).status, 303);
  });

  test('header keamanan pada halaman, galat, JSON, dan unduhan', async () => {
    const halaman = [await a.get('/aplikasi/'), await a.get('/aplikasi/tidak-ada'), await new Klien(s.base).get('/api/kesehatan'), await a.get('/aplikasi/ekspor/lahan.csv')];
    for (const r of halaman) {
      assert.equal(r.headers.get('content-security-policy'), "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'");
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(r.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN');
    }
    assert.equal(halaman[0].headers.get('cache-control'), 'no-store');
    assert.equal(halaman[1].status, 404);
    assert.match(halaman[1].teks, /Halaman tidak ditemukan/);
    assert.doesNotMatch(halaman[1].teks, /at .*\.mjs:\d+/, 'tanpa jejak tumpukan pada 404');
    assert.equal(halaman[3].headers.get('cache-control'), 'no-store');
  });

  test('badan > 100 KB → 413; jenis isi selain urlencoded → 415', async () => {
    const token = await a.csrf();
    const besar = await a.post('/aplikasi/lahan/baru', {}, { mentah: `_csrf=${token}&nama=${'a'.repeat(110 * 1024)}` });
    assert.equal(besar.status, 413);
    const json = await a.post('/aplikasi/lahan/baru', {}, { headers: { 'content-type': 'application/json' }, mentah: JSON.stringify({ _csrf: token, ...dataLahan }) });
    assert.equal(json.status, 415);
    const multipart = await a.post('/aplikasi/lahan/baru', {}, { headers: { 'content-type': 'multipart/form-data; boundary=x' }, mentah: '--x--' });
    assert.equal(multipart.status, 415);
  });

  test('XSS: nama lahan <script> tampil ter-escape di semua halaman', async () => {
    const jahat = '<script>alert("xss")</script><img src=x onerror=alert(1)>';
    const id = await buatLahan(a, { nama: jahat, catatan: '"><svg onload=alert(2)>', desa: "a'b" });
    for (const p of [`/aplikasi/lahan/${id}`, '/aplikasi/lahan', `/aplikasi/lahan/${id}/ubah`, `/aplikasi/lahan/${id}/hapus`, `/aplikasi/lahan/${id}/musim/baru`]) {
      const r = await a.get(p);
      assert.equal(r.status, 200, p);
      assert.ok(!r.teks.includes('<script>alert'), `${p} memuat <script> mentah`);
      assert.ok(!r.teks.includes('<img src=x'), `${p} memuat <img> mentah`);
      assert.ok(!r.teks.includes('<svg onload'), `${p} memuat <svg> mentah`);
    }
    const detail = await a.get(`/aplikasi/lahan/${id}`);
    assert.ok(detail.teks.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));
    assert.ok(detail.teks.includes('<title>&lt;script&gt;'), 'judul halaman juga di-escape');
    // Nama pengguna berisi HTML juga di-escape di menu.
    const k = await penggunaBaru(s.base, { nama: '<b onclick=x>Jahat</b>', ip: '10.20.0.7' });
    const dasbor = await k.get('/aplikasi/');
    assert.ok(!dasbor.teks.includes('<b onclick=x>'));
    assert.ok(dasbor.teks.includes('&lt;b onclick=x&gt;Jahat&lt;/b&gt;'));
  });

  test('rute admin ditolak untuk non-admin (403) dan tamu (dialihkan ke masuk)', async () => {
    for (const p of ['/aplikasi/admin', '/aplikasi/admin/pengguna', '/aplikasi/admin/pengguna/1', '/aplikasi/admin/ekspor', '/aplikasi/admin/ekspor/pengguna.csv']) {
      assert.equal((await a.get(p)).status, 403, p);
      const tamu = await new Klien(s.base).get(p);
      assert.equal(tamu.status, 302, p);
      assert.match(tamu.lokasi, /^\/aplikasi\/masuk\?lanjut=/);
    }
    const token = await a.csrf();
    const idA = s.db.nilai('SELECT id FROM pengguna WHERE email = ?', 'aman-a@contoh.id');
    for (const aksi of ['aktif', 'peran', 'reset-sandi']) {
      const r = await a.post(`/aplikasi/admin/pengguna/${idA}/${aksi}`, { _csrf: token, aktif: '0', peran: 'admin' });
      assert.equal(r.status, 403, aksi);
    }
    assert.equal(s.db.nilai('SELECT peran FROM pengguna WHERE id = ?', idA), 'pengguna');
  });

  test('metode tidak dikenal → 405; tamu ke halaman wajib masuk → dialihkan', async () => {
    const r = await fetch(s.base + '/aplikasi/lahan', { method: 'DELETE' });
    assert.equal(r.status, 405);
    const r2 = await a.post('/aplikasi/lahan', { _csrf: await a.csrf() });
    assert.equal(r2.status, 405);
    assert.match(r2.headers.get('allow'), /GET/);
    const tamu = await new Klien(s.base).post('/aplikasi/lahan/baru', dataLahan);
    assert.equal(tamu.status, 303);
    assert.equal(tamu.lokasi, '/aplikasi/masuk');
  });

  test('berkas statis mode dev: hanya di bawah PUBLIC_DIR', async () => {
    const ok = await fetch(s.base + '/data/kriteria-tanah.json');
    assert.equal(ok.status, 200);
    for (const p of ['/data/../../config.mjs', '/data/%2e%2e/%2e%2e/config.mjs', '/assets/..%5c..%5cconfig.mjs', '/data/tidak-ada.json']) {
      const r = await fetch(s.base + p);
      assert.ok([400, 404].includes(r.status), `${p} → ${r.status}`);
    }
  });
});
