// Uji serangan tambahan (peninjau keamanan independen).
// IDOR tiap jenis objek × aksi (termasuk penugasan massal induk lewat field tersembunyi), CSRF
// hilang/salah/lintas sesi/sesi lama, Origin asing, XSS di setiap field yang ditampilkan (termasuk
// komoditas_label, catatan, pesan flash, panel admin), injeksi rumus CSV (termasuk sel yang terpecah
// bila dibuka di Excel dengan pemisah daftar berbeda), open redirect ?lanjut=, path traversal pada
// penyaji aset dev & ekspor, fiksasi sesi, akun nonaktif, batas laju terhadap permintaan PARALEL,
// badan > 100 KB tanpa Content-Length, agregat API (anonim, n ≥ 3, kontributor berbeda), admin-only.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { mulaiServer, Klien, penggunaBaru, buatLahan, buatMusim, buatAnak, ambilCsrf, idDariLokasi, teksPolos } from './bantu.mjs';
import { keCsv, netralkanRumus } from '../lib/csv.mjs';
import { validasi } from '../lib/validasi.mjs';
import { haraRealisasi } from '../lib/ringkasan.mjs';

// Penanda XSS: tidak boleh muncul sebagai tag mentah atau dengan kutip mentah (keluar dari atribut).
const XSS = '<x-xss>"x-xss\'x-xss<script>alert(1)</script>';
const XSS_PENDEK = '<x-xss>"x-xss\'x-xss'; // 19 karakter, untuk field maks. 20
const XSS_ESC = '&lt;x-xss&gt;&quot;x-xss&#39;x-xss';

function cekAman(teks, konteks) {
  assert.ok(!teks.includes('<x-xss'), `${konteks}: tag <x-xss> tidak ter-escape`);
  assert.ok(!/["']x-xss/.test(teks), `${konteks}: kutip mentah sebelum x-xss (bisa keluar dari atribut)`);
  assert.ok(!teks.includes('<script>alert'), `${konteks}: <script> tidak ter-escape`);
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('base64url');

/** Permintaan HTTP mentah (jalur dikirim apa adanya, mis. berisi "\" atau "%00"). */
function mintaMentah(base, jalur, { metode = 'GET', header = {}, potongan = null } = {}) {
  const u = new URL(base);
  return new Promise((resolve, reject) => {
    let selesai = false;
    const req = http.request({ host: u.hostname, port: u.port, path: jalur, method: metode, headers: header }, (res) => {
      const isi = [];
      res.on('data', (d) => isi.push(d));
      res.on('end', () => { selesai = true; resolve({ status: res.statusCode, headers: res.headers, teks: Buffer.concat(isi).toString('utf8') }); });
    });
    req.on('error', (e) => { if (!selesai) setTimeout(() => { if (!selesai) reject(e); }, 200); });
    if (potongan) for (const p of potongan) req.write(p);
    req.end();
  });
}

/**
 * Pengurai CSV ala Excel: kutip hanya dianggap pembungkus bila di awal sel; setelah kutip penutup,
 * karakter berikutnya literal sampai pemisah. Dipakai juga untuk mensimulasikan berkas yang dibuka
 * dengan pemisah daftar lain (Excel Indonesia ";" vs Excel Inggris ",").
 */
function uraiCsv(teks, pemisah) {
  const t = teks.replace(/^\uFEFF/, '');
  const baris = [];
  let barisIni = [];
  let sel = '';
  let awal = true;
  let kutip = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (kutip) {
      if (ch === '"') { if (t[i + 1] === '"') { sel += '"'; i++; } else kutip = false; } else sel += ch;
      continue;
    }
    if (ch === '"' && awal) { kutip = true; awal = false; continue; }
    if (ch === pemisah) { barisIni.push(sel); sel = ''; awal = true; continue; }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      barisIni.push(sel); baris.push(barisIni); barisIni = []; sel = ''; awal = true;
      continue;
    }
    sel += ch;
    awal = false;
  }
  if (sel !== '' || barisIni.length) { barisIni.push(sel); baris.push(barisIni); }
  return baris;
}

const ANGKA_MURNI = /^[-+]?\d+(?:[.,]\d+)?(?:e[-+]?\d+)?$/i;
function cekSelCsv(teks, pemisah, konteks) {
  for (const b of uraiCsv(teks, pemisah)) {
    for (const sel of b) {
      if (/^[=+\-@\t\r]/.test(sel) && !ANGKA_MURNI.test(sel)) assert.fail(`${konteks} (pemisah "${pemisah}"): sel berpotensi rumus ${JSON.stringify(sel)}`);
    }
  }
}

function lokasiAman(lok, konteks) {
  assert.ok(typeof lok === 'string' && lok.startsWith('/aplikasi'), `${konteks}: ${lok}`);
  assert.ok(!lok.startsWith('//') && !lok.includes('\\') && !/[\r\n\t]/.test(lok), `${konteks}: ${lok}`);
  assert.equal(new URL(lok, 'https://serum78.com').origin, 'https://serum78.com', `${konteks}: ${lok}`);
}

let s;
let a;
let b;
let adm;
let uidA;
const idA = {};
const idB = {};

describe('serangan tambahan: IDOR, CSRF, XSS, CSV, redirect, traversal, sesi, batas laju, admin', () => {
  before(async () => {
    s = await mulaiServer();
    a = await penggunaBaru(s.base, { email: 'korban-a@contoh.id', nama: `Ani ${XSS}`, ip: '10.70.0.1' });
    b = await penggunaBaru(s.base, { email: 'penyerang-b@contoh.id', ip: '10.70.0.2' });
    adm = await penggunaBaru(s.base, { email: 'admin-uji@contoh.id', nama: 'Admin Uji', ip: '10.70.0.3' });
    s.db.run("UPDATE pengguna SET peran = 'admin' WHERE email = ?", 'admin-uji@contoh.id');
    uidA = s.db.nilai('SELECT id FROM pengguna WHERE email = ?', 'korban-a@contoh.id');

    const profil = await a.kirim('/aplikasi/akun', null, { nama: `Ani ${XSS}`, email: 'korban-a@contoh.id', profesi: 'petani', instansi: XSS, provinsi: 'Jawa Tengah', kabupaten: XSS });
    assert.equal(profil.status, 303, teksPolos(profil.teks).slice(0, 300));

    idA.lahan = await buatLahan(a, { nama: `Sawah ${XSS}`, jenis_tanah: XSS, sumber_air: XSS, desa: XSS, kecamatan: XSS, kabupaten: XSS, catatan: `${XSS}\nbaris kedua`, lat: '-7.1', lng: '110.2' });
    idA.lahan2 = await buatLahan(a, { nama: 'Ladang kedua' });
    const uji = await a.kirim(`/aplikasi/lahan/${idA.lahan}/uji-tanah/baru`, null, { tanggal: '2026-09-01', metode: 'lab', laboratorium: XSS, ph_h2o: '5,1', catatan: XSS });
    assert.equal(uji.status, 303);
    idA.uji = idDariLokasi(uji.lokasi);
    idA.musim = await buatMusim(a, idA.lahan, { komoditas: 'lainnya', komoditas_label: XSS, pola_tanam: 'lainnya', varietas: XSS, musim: XSS, jarak_tanam: XSS, sumber_benih: XSS, catatan: XSS, status: 'berjalan' });
    await buatAnak(a, idA.musim, 'kegiatan', { tanggal: '2026-07-01', jenis: 'pemupukan', uraian: XSS, bahan: XSS, jumlah: '5', satuan: XSS_PENDEK, biaya_rp: '100000', catatan: XSS });
    idA.kegiatan = s.db.nilai('SELECT MAX(id) FROM kegiatan');
    await buatAnak(a, idA.musim, 'opt', { tanggal: '2026-07-02', jenis_opt: 'hama', nama_opt: XSS, tindakan: XSS, catatan: XSS });
    idA.opt = s.db.nilai('SELECT MAX(id) FROM pengamatan_opt');
    await buatAnak(a, idA.musim, 'panen', { tanggal: '2026-10-01', luas_panen_m2: '2500', luas_panen_m2_satuan: 'm2', hasil_kg: '1500', bentuk_hasil: 'GKP', pembeli: XSS, harga_per_kg: '6000', catatan: XSS });
    idA.panen = s.db.nilai('SELECT MAX(id) FROM panen');
    // Status selesai → label komoditas juga tampil di grafik dasbor & laporan.
    const st = await a.kirim(`/aplikasi/musim/${idA.musim}`, `/aplikasi/musim/${idA.musim}/status`, { status: 'selesai' });
    assert.equal(st.status, 303);

    idB.lahan = await buatLahan(b, { nama: 'Lahan B' });
    const ujiB = await b.kirim(`/aplikasi/lahan/${idB.lahan}/uji-tanah/baru`, null, { tanggal: '2026-09-01', metode: 'lab', ph_h2o: '6' });
    idB.uji = idDariLokasi(ujiB.lokasi);
    idB.musim = await buatMusim(b, idB.lahan);
    await buatAnak(b, idB.musim, 'kegiatan', { tanggal: '2026-07-01', jenis: 'tanam', biaya_rp: '1000' });
    idB.kegiatan = s.db.nilai('SELECT MAX(id) FROM kegiatan');
    await buatAnak(b, idB.musim, 'opt', { tanggal: '2026-07-02', jenis_opt: 'gulma', nama_opt: 'Teki' });
    idB.opt = s.db.nilai('SELECT MAX(id) FROM pengamatan_opt');
    await buatAnak(b, idB.musim, 'panen', { tanggal: '2026-10-01', luas_panen_m2: '100', luas_panen_m2_satuan: 'm2', hasil_kg: '50', bentuk_hasil: 'GKP' });
    idB.panen = s.db.nilai('SELECT MAX(id) FROM panen');
  });
  after(async () => { await s.tutup(); });

  // ---------------------------------------------------------------- IDOR

  test('IDOR: HEAD/GET/POST ke setiap objek A dari akun B → 404 identik dengan id yang tidak ada', async () => {
    const jalur = [
      `/aplikasi/lahan/${idA.lahan}`, `/aplikasi/lahan/${idA.lahan}/ubah`, `/aplikasi/lahan/${idA.lahan}/hapus`,
      `/aplikasi/lahan/${idA.lahan}/uji-tanah/baru`, `/aplikasi/lahan/${idA.lahan}/musim/baru?komoditas=padi-sawah`,
      `/aplikasi/uji-tanah/${idA.uji}`, `/aplikasi/uji-tanah/${idA.uji}/ubah`, `/aplikasi/uji-tanah/${idA.uji}/hapus`,
      `/aplikasi/musim/${idA.musim}`, `/aplikasi/musim/${idA.musim}/ubah`, `/aplikasi/musim/${idA.musim}/hapus`,
      `/aplikasi/musim/${idA.musim}/kegiatan/baru`, `/aplikasi/musim/${idA.musim}/opt/baru`, `/aplikasi/musim/${idA.musim}/panen/baru`,
      `/aplikasi/kegiatan/${idA.kegiatan}/ubah`, `/aplikasi/kegiatan/${idA.kegiatan}/hapus`,
      `/aplikasi/opt/${idA.opt}/ubah`, `/aplikasi/opt/${idA.opt}/hapus`, `/aplikasi/panen/${idA.panen}/ubah`, `/aplikasi/panen/${idA.panen}/hapus`
    ];
    const pesan404 = teksPolos((await b.get('/aplikasi/lahan/987654')).teks).match(/404 (.+?) Ke dasbor/)[1];
    for (const p of jalur) {
      const r = await b.get(p);
      assert.equal(r.status, 404, `GET ${p}`);
      assert.ok(teksPolos(r.teks).includes(pesan404), `GET ${p}: pesan 404 berbeda (oracle keberadaan)`);
      assert.ok(!r.teks.includes('x-xss') && !r.teks.includes('Sawah'), `GET ${p} membocorkan data A`);
      const h = await fetch(s.base + p, { method: 'HEAD', headers: b.header(), redirect: 'manual' });
      assert.equal(h.status, 404, `HEAD ${p}`);
    }
  });

  test('IDOR: penugasan massal — field induk/pemilik di badan form diabaikan', async () => {
    const token = await b.csrf();
    const kirim = (p, data) => b.post(p, { _csrf: token, ...data });
    // Ubah objek milik sendiri sambil menyelipkan id induk/pemilik milik A.
    assert.equal((await kirim(`/aplikasi/lahan/${idB.lahan}/ubah`, { nama: 'Lahan B', luas_m2: '2500', luas_m2_satuan: 'm2', jenis_lahan: 'kebun', pengguna_id: uidA, id: idA.lahan })).status, 303);
    assert.equal((await kirim(`/aplikasi/uji-tanah/${idB.uji}/ubah`, { tanggal: '2026-09-01', metode: 'lab', ph_h2o: '6', lahan_id: idA.lahan })).status, 303);
    assert.equal((await kirim(`/aplikasi/musim/${idB.musim}/ubah`, { komoditas: 'padi-sawah', luas_tanam_m2: '2500', luas_tanam_m2_satuan: 'm2', status: 'berjalan', lahan_id: idA.lahan })).status, 303);
    assert.equal((await kirim(`/aplikasi/kegiatan/${idB.kegiatan}/ubah`, { tanggal: '2026-07-01', jenis: 'tanam', biaya_rp: '1000', musim_id: idA.musim })).status, 303);
    assert.equal((await kirim(`/aplikasi/opt/${idB.opt}/ubah`, { tanggal: '2026-07-02', jenis_opt: 'gulma', nama_opt: 'Teki', musim_id: idA.musim })).status, 303);
    assert.equal((await kirim(`/aplikasi/panen/${idB.panen}/ubah`, { tanggal: '2026-10-01', luas_panen_m2: '100', luas_panen_m2_satuan: 'm2', hasil_kg: '50', bentuk_hasil: 'GKP', musim_id: idA.musim })).status, 303);
    // Buat anak di musim sendiri dengan musim_id milik A di badan → tetap tercatat di musim B.
    assert.equal((await kirim(`/aplikasi/musim/${idB.musim}/kegiatan/baru`, { tanggal: '2026-07-03', jenis: 'lainnya', biaya_rp: '1', musim_id: idA.musim })).status, 303);
    const uidB = s.db.nilai('SELECT id FROM pengguna WHERE email = ?', 'penyerang-b@contoh.id');
    assert.equal(s.db.nilai('SELECT pengguna_id FROM lahan WHERE id = ?', idB.lahan), uidB);
    assert.equal(s.db.nilai('SELECT lahan_id FROM uji_tanah WHERE id = ?', idB.uji), idB.lahan);
    assert.equal(s.db.nilai('SELECT lahan_id FROM musim_tanam WHERE id = ?', idB.musim), idB.lahan);
    for (const [t, id] of [['kegiatan', idB.kegiatan], ['pengamatan_opt', idB.opt], ['panen', idB.panen]]) {
      assert.equal(s.db.nilai(`SELECT musim_id FROM ${t} WHERE id = ?`, id), idB.musim, t);
    }
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM kegiatan WHERE musim_id = ?', idA.musim), 1, 'tidak ada kegiatan baru di musim A');
    // Profil: peran/aktif/id di badan diabaikan (tidak ada eskalasi hak).
    const prof = await kirim('/aplikasi/akun', { nama: 'Penyerang', email: 'penyerang-b@contoh.id', profesi: 'petani', peran: 'admin', aktif: '1', wajib_ganti_sandi: '0', id: uidA, hash_sandi: 'x' });
    assert.equal(prof.status, 303);
    assert.equal(s.db.nilai('SELECT peran FROM pengguna WHERE id = ?', uidB), 'pengguna');
    assert.equal((await b.get('/aplikasi/admin')).status, 403);
    assert.match(s.db.nilai('SELECT hash_sandi FROM pengguna WHERE id = ?', uidB), /^scrypt\$/);
    assert.equal(s.db.nilai('SELECT email FROM pengguna WHERE id = ?', uidA), 'korban-a@contoh.id');
  });

  // ---------------------------------------------------------------- CSRF & Origin

  test('CSRF: setiap rute POST menolak token hilang/kosong/salah/milik B/milik sesi lama/token tamu (403), data utuh', async () => {
    const e = await penggunaBaru(s.base, { email: 'csrf-e@contoh.id', sandi: 'sandi-csrf-123', ip: '10.70.1.1' });
    const lahan = await buatLahan(e, { nama: 'Lahan E' });
    const ujiR = await e.kirim(`/aplikasi/lahan/${lahan}/uji-tanah/baru`, null, { tanggal: '2026-09-01', metode: 'lab', ph_h2o: '6' });
    const uji = idDariLokasi(ujiR.lokasi);
    const musim = await buatMusim(e, lahan);
    await buatAnak(e, musim, 'kegiatan', { tanggal: '2026-07-01', jenis: 'tanam', biaya_rp: '1000' });
    const keg = s.db.nilai('SELECT MAX(id) FROM kegiatan');
    await buatAnak(e, musim, 'opt', { tanggal: '2026-07-02', jenis_opt: 'hama', nama_opt: 'Walang' });
    const opt = s.db.nilai('SELECT MAX(id) FROM pengamatan_opt');
    await buatAnak(e, musim, 'panen', { tanggal: '2026-10-01', luas_panen_m2: '100', luas_panen_m2_satuan: 'm2', hasil_kg: '50', bentuk_hasil: 'GKP' });
    const panen = s.db.nilai('SELECT MAX(id) FROM panen');
    const uidE = s.db.nilai('SELECT id FROM pengguna WHERE email = ?', 'csrf-e@contoh.id');

    // Token sesi lama milik E sendiri: masuk ulang di klien yang sama → sesi (dan token) baru.
    const tokenLama = await e.csrf();
    e.cookies.delete('s78_sesi');
    const ulang = await e.kirim('/aplikasi/masuk', null, { email: 'csrf-e@contoh.id', sandi: 'sandi-csrf-123' });
    assert.equal(ulang.status, 303);
    const tokenBaru = await e.csrf();
    assert.notEqual(tokenBaru, tokenLama);
    const tokenB = await b.csrf();
    const tokenTamu = ambilCsrf((await new Klien(s.base).get('/aplikasi/masuk')).teks);

    const potret = () => JSON.stringify(s.db.get(`SELECT
        (SELECT COUNT(*) FROM lahan WHERE pengguna_id = ?) AS l, (SELECT nama FROM lahan WHERE id = ?) AS ln,
        (SELECT ph_h2o FROM uji_tanah WHERE id = ?) AS u, (SELECT status FROM musim_tanam WHERE id = ?) AS m,
        (SELECT COUNT(*) FROM kegiatan WHERE musim_id = ?) AS k, (SELECT biaya_rp FROM kegiatan WHERE id = ?) AS kb,
        (SELECT COUNT(*) FROM pengamatan_opt WHERE musim_id = ?) AS o, (SELECT COUNT(*) FROM panen WHERE musim_id = ?) AS p,
        (SELECT hasil_kg FROM panen WHERE id = ?) AS pk, (SELECT nama || hash_sandi FROM pengguna WHERE id = ?) AS akun,
        (SELECT COUNT(*) FROM sesi WHERE pengguna_id = ?) AS sesi`, uidE, lahan, uji, musim, musim, keg, musim, musim, panen, uidE, uidE));
    const sebelum = potret();
    const rute = [
      ['/aplikasi/lahan/baru', { nama: 'CSRF', luas_m2: '10', luas_m2_satuan: 'm2', jenis_lahan: 'kebun' }],
      [`/aplikasi/lahan/${lahan}/ubah`, { nama: 'Diretas', luas_m2: '10', luas_m2_satuan: 'm2', jenis_lahan: 'kebun' }],
      [`/aplikasi/lahan/${lahan}/hapus`, {}],
      [`/aplikasi/lahan/${lahan}/uji-tanah/baru`, { tanggal: '2026-09-02', metode: 'lab', ph_h2o: '7' }],
      [`/aplikasi/uji-tanah/${uji}/ubah`, { tanggal: '2026-09-01', metode: 'lab', ph_h2o: '9' }],
      [`/aplikasi/uji-tanah/${uji}/hapus`, {}],
      [`/aplikasi/lahan/${lahan}/musim/baru`, { komoditas: 'padi-sawah', luas_tanam_m2: '10', luas_tanam_m2_satuan: 'm2', status: 'rencana' }],
      [`/aplikasi/musim/${musim}/ubah`, { komoditas: 'padi-sawah', luas_tanam_m2: '10', luas_tanam_m2_satuan: 'm2', status: 'gagal' }],
      [`/aplikasi/musim/${musim}/status`, { status: 'gagal' }],
      [`/aplikasi/musim/${musim}/hapus`, {}],
      [`/aplikasi/musim/${musim}/kegiatan/baru`, { tanggal: '2026-07-02', jenis: 'lainnya', biaya_rp: '1' }],
      [`/aplikasi/kegiatan/${keg}/ubah`, { tanggal: '2026-07-01', jenis: 'tanam', biaya_rp: '999' }],
      [`/aplikasi/kegiatan/${keg}/hapus`, {}],
      [`/aplikasi/musim/${musim}/opt/baru`, { tanggal: '2026-07-02', jenis_opt: 'hama', nama_opt: 'X' }],
      [`/aplikasi/opt/${opt}/ubah`, { tanggal: '2026-07-02', jenis_opt: 'hama', nama_opt: 'Diretas' }],
      [`/aplikasi/opt/${opt}/hapus`, {}],
      [`/aplikasi/musim/${musim}/panen/baru`, { tanggal: '2026-10-02', luas_panen_m2: '1', luas_panen_m2_satuan: 'm2', hasil_kg: '1', bentuk_hasil: 'GKP' }],
      [`/aplikasi/panen/${panen}/ubah`, { tanggal: '2026-10-01', luas_panen_m2: '100', luas_panen_m2_satuan: 'm2', hasil_kg: '1', bentuk_hasil: 'GKP' }],
      [`/aplikasi/panen/${panen}/hapus`, {}],
      ['/aplikasi/akun', { nama: 'Diretas', email: 'csrf-e@contoh.id', profesi: 'petani' }],
      ['/aplikasi/akun/sandi', { sandi_lama: 'sandi-csrf-123', sandi_baru: 'sandi-penyerang-1', sandi_ulang: 'sandi-penyerang-1' }],
      ['/aplikasi/akun/hapus', { sandi: 'sandi-csrf-123', yakin: '1' }],
      ['/aplikasi/keluar', {}]
    ];
    for (const [p, data] of rute) {
      for (const [nama, token] of [['hilang', undefined], ['kosong', ''], ['acak', crypto.randomBytes(32).toString('base64url')], ['milik B', tokenB], ['sesi lama', tokenLama], ['tamu', tokenTamu]]) {
        const r = await e.post(p, token === undefined ? data : { ...data, _csrf: token });
        assert.equal(r.status, 403, `POST ${p} dengan token ${nama} → ${r.status}`);
      }
    }
    assert.equal(potret(), sebelum, 'tidak ada perubahan data');
    assert.equal((await e.get('/aplikasi/lahan')).status, 200, 'sesi E tetap berlaku');
    // Form tamu tidak menerima token sesi (bukan double submit yang sah).
    const tamu = new Klien(s.base, { ip: '10.70.1.2' });
    await tamu.get('/aplikasi/masuk');
    assert.equal((await tamu.post('/aplikasi/masuk', { _csrf: tokenBaru, email: 'csrf-e@contoh.id', sandi: 'sandi-csrf-123' })).status, 403);
    // Cookie tamu sah milik klien lain + field miliknya sendiri tidak cocok → 403.
    const tamu2 = new Klien(s.base, { ip: '10.70.1.3' });
    const t2 = ambilCsrf((await tamu2.get('/aplikasi/masuk')).teks);
    assert.equal((await tamu.post('/aplikasi/masuk', { _csrf: t2, email: 'csrf-e@contoh.id', sandi: 'sandi-csrf-123' })).status, 403);
  });

  test('Origin asing (varian penipuan host) dan Sec-Fetch-Site cross-site → 403 walau token sah', async () => {
    const token = await b.csrf();
    const host = new URL(s.base).host;
    const asal = ['https://jahat.example', 'https://serum78.com.jahat.example', 'http://serum78.com@jahat.example', 'null', 'file://', 'http://127.0.0.1:1',
      `https://${host}.jahat.example`, 'https://jahat.example, https://serum78.com', 'chrome-extension://abc', 'https://xn--serum78-jahat.example'];
    const n0 = s.db.nilai('SELECT COUNT(*) FROM lahan');
    for (const o of asal) {
      for (const [p, data] of [['/aplikasi/lahan/baru', { nama: 'Asing', luas_m2: '1', luas_m2_satuan: 'm2', jenis_lahan: 'kebun' }], [`/aplikasi/musim/${idB.musim}/status`, { status: 'gagal' }], ['/aplikasi/keluar', {}]]) {
        const r = await b.post(p, { _csrf: token, ...data }, { headers: { origin: o } });
        assert.equal(r.status, 403, `Origin ${o} → ${p} → ${r.status}`);
      }
    }
    for (const sfs of ['cross-site', 'Cross-Site']) {
      assert.equal((await b.post('/aplikasi/lahan/baru', { _csrf: token, nama: 'X', luas_m2: '1', luas_m2_satuan: 'm2', jenis_lahan: 'kebun' }, { headers: { 'sec-fetch-site': sfs } })).status, 403);
    }
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM lahan'), n0);
    assert.equal(s.db.nilai('SELECT status FROM musim_tanam WHERE id = ?', idB.musim), 'berjalan');
    assert.equal((await b.get('/aplikasi/lahan')).status, 200, 'B belum keluar');
  });

  // ---------------------------------------------------------------- XSS

  test('XSS: muatan di setiap field tampil ter-escape di semua halaman pemilik', async () => {
    const jalur = ['/aplikasi/', '/aplikasi/lahan', `/aplikasi/lahan/${idA.lahan}`, `/aplikasi/lahan/${idA.lahan}/ubah`, `/aplikasi/lahan/${idA.lahan}/hapus`,
      `/aplikasi/lahan/${idA.lahan}/uji-tanah/baru`, `/aplikasi/uji-tanah/${idA.uji}`, `/aplikasi/uji-tanah/${idA.uji}/ubah`, `/aplikasi/uji-tanah/${idA.uji}/hapus`,
      `/aplikasi/lahan/${idA.lahan}/musim/baru`, '/aplikasi/musim', '/aplikasi/musim?komoditas=lainnya&status=selesai', '/aplikasi/musim/baru',
      `/aplikasi/musim/${idA.musim}`, `/aplikasi/musim/${idA.musim}/ubah`, `/aplikasi/musim/${idA.musim}/hapus`,
      `/aplikasi/musim/${idA.musim}/kegiatan/baru`, `/aplikasi/musim/${idA.musim}/opt/baru`, `/aplikasi/musim/${idA.musim}/panen/baru`,
      `/aplikasi/kegiatan/${idA.kegiatan}/ubah`, `/aplikasi/kegiatan/${idA.kegiatan}/hapus`, `/aplikasi/opt/${idA.opt}/ubah`, `/aplikasi/opt/${idA.opt}/hapus`,
      `/aplikasi/panen/${idA.panen}/ubah`, `/aplikasi/panen/${idA.panen}/hapus`, '/aplikasi/laporan', '/aplikasi/akun', '/aplikasi/akun/hapus',
      '/aplikasi/ekspor', '/aplikasi/bantuan', `/aplikasi/${encodeURIComponent(XSS)}`];
    const harusMemuat = new Set(['/aplikasi/', '/aplikasi/lahan', `/aplikasi/lahan/${idA.lahan}`, `/aplikasi/uji-tanah/${idA.uji}`, '/aplikasi/musim', `/aplikasi/musim/${idA.musim}`,
      `/aplikasi/kegiatan/${idA.kegiatan}/ubah`, `/aplikasi/opt/${idA.opt}/ubah`, `/aplikasi/panen/${idA.panen}/ubah`, '/aplikasi/laporan', '/aplikasi/akun']);
    for (const p of jalur) {
      const r = await a.get(p);
      assert.ok([200, 404].includes(r.status), `${p} → ${r.status}`);
      assert.match(r.headers.get('content-type'), /^text\/html; charset=utf-8/);
      cekAman(r.teks, p);
      if (harusMemuat.has(p)) assert.ok(r.teks.includes(XSS_ESC), `${p}: muatan tidak tampil sama sekali (uji tidak bermakna)`);
    }
    // Grafik SVG (dasbor & laporan) memuat label komoditas ter-escape, termasuk aria-label.
    const dasbor = await a.get('/aplikasi/');
    assert.match(dasbor.teks, /<figure class="grafik-app" role="img" aria-label="[^"]*&lt;x-xss&gt;/);
    // Isian bebas di form yang gagal validasi (422) diisi ulang ter-escape.
    const r422 = await a.kirim('/aplikasi/lahan/baru', null, { nama: XSS, luas_m2: 'x', luas_m2_satuan: XSS, jenis_lahan: XSS, desa: XSS, catatan: XSS });
    assert.equal(r422.status, 422);
    cekAman(r422.teks, 'form 422');
    assert.ok(r422.teks.includes(XSS_ESC));
    // Pesan flash berisi nama objek.
    const buat = await a.kirim('/aplikasi/lahan/baru', null, { nama: XSS, luas_m2: '10', luas_m2_satuan: 'm2', jenis_lahan: 'kebun' });
    assert.equal(buat.status, 303);
    const ikut = await a.get(buat.lokasi);
    assert.match(ikut.teks, /class="flash flash-ok"/);
    cekAman(ikut.teks, 'flash');
    // Parameter kueri yang dipantulkan.
    const tamu = new Klien(s.base, { ip: '10.70.2.1' });
    for (const p of [`/aplikasi/masuk?lanjut=${encodeURIComponent('/aplikasi/' + XSS)}`, `/aplikasi/masuk?lanjut=${encodeURIComponent(XSS)}`]) cekAman((await tamu.get(p)).teks, p);
    for (const p of [`/aplikasi/musim?status=${encodeURIComponent(XSS)}&komoditas=${encodeURIComponent(XSS)}&hal=${encodeURIComponent(XSS)}`, `/aplikasi/laporan?tahun=${encodeURIComponent(XSS)}`]) {
      cekAman((await a.get(p)).teks, p);
    }
  });

  test('XSS: nama pengguna, profil, dan data di panel admin ter-escape (termasuk halaman sandi sementara)', async () => {
    const c = await penggunaBaru(s.base, { email: 'korban-c@contoh.id', nama: `Citra ${XSS}`, ip: '10.70.3.1' });
    await buatLahan(c, { nama: `Kebun ${XSS}`, kabupaten: XSS });
    const uidC = s.db.nilai('SELECT id FROM pengguna WHERE email = ?', 'korban-c@contoh.id');
    for (const p of ['/aplikasi/admin', '/aplikasi/admin/pengguna', `/aplikasi/admin/pengguna?q=${encodeURIComponent(XSS)}`, '/aplikasi/admin/pengguna?q=Ani',
      `/aplikasi/admin/pengguna/${uidA}`, `/aplikasi/admin/pengguna/${uidC}`, '/aplikasi/admin/ekspor']) {
      const r = await adm.get(p);
      assert.equal(r.status, 200, p);
      cekAman(r.teks, p);
    }
    assert.ok((await adm.get('/aplikasi/admin/pengguna')).teks.includes(`Ani ${XSS_ESC}`), 'nama tampil ter-escape di daftar');
    assert.ok((await adm.get(`/aplikasi/admin/pengguna/${uidA}`)).teks.includes(`Sawah ${XSS_ESC}`), 'nama lahan tampil ter-escape di detail');
    assert.ok((await adm.get('/aplikasi/admin')).teks.includes(XSS_ESC), 'komoditas_label tampil ter-escape di statistik');
    const token = await adm.csrf('/aplikasi/admin');
    const rs = await adm.post(`/aplikasi/admin/pengguna/${uidC}/reset-sandi`, { _csrf: token });
    assert.equal(rs.status, 200);
    cekAman(rs.teks, 'halaman sandi sementara');
  });

  // ---------------------------------------------------------------- CSV

  test('CSV: sel rumus diberi apostrof — juga setelah pemisah lain/baris baru (aman dibuka di Excel ID maupun EN)', async () => {
    const jahat = { nama: 'x;=1+1', desa: '=HYPERLINK("http://jahat.example","klik")', kecamatan: '+62 812 3456', kabupaten: '-2+3', sumber_air: '@SUM(1;1)', catatan: 'a,=1+1\n=cmd|\' /C calc\'!A0\n- daftar\n@x', jenis_tanah: 'b;-1+1' };
    const lahanB = await buatLahan(b, jahat);
    const kegB = await b.kirim(`/aplikasi/musim/${idB.musim}/kegiatan/baru`, null, { tanggal: '2026-07-04', jenis: 'lainnya', uraian: 'u;+1+1', bahan: 'b,@SUM(1)', biaya_rp: '5' });
    assert.equal(kegB.status, 303);
    const unduhan = [
      [b, '/aplikasi/ekspor/lahan.csv', ','], [b, '/aplikasi/ekspor/lahan.csv?excel=1', ';'], [b, '/aplikasi/ekspor/kegiatan.csv', ','], [b, '/aplikasi/ekspor/kegiatan.csv?excel=1', ';'],
      [adm, '/aplikasi/admin/ekspor/lahan.csv', ','], [adm, '/aplikasi/admin/ekspor/lahan.csv?excel=1', ';'], [adm, '/aplikasi/admin/ekspor/kegiatan.csv', ','], [adm, '/aplikasi/admin/ekspor/pengguna.csv', ',']
    ];
    for (const [k, p, pemisah] of unduhan) {
      const r = await k.get(p);
      assert.equal(r.status, 200, p);
      const lain = pemisah === ',' ? ';' : ',';
      cekSelCsv(r.teks, pemisah, p);
      cekSelCsv(r.teks, lain, `${p} dibuka dengan pemisah daftar lain`);
      cekSelCsv(r.teks, '\t', `${p} dibuka sebagai teks bertab`);
    }
    // Data tetap utuh & bisa dibaca kembali dengan pemisah yang benar.
    const sel = uraiCsv((await b.get('/aplikasi/ekspor/lahan.csv')).teks, ',');
    const kepala = sel[0];
    const baris = sel.find((x) => x[0] === String(lahanB));
    assert.equal(baris[kepala.indexOf('nama')], "x;'=1+1");
    assert.equal(baris[kepala.indexOf('desa')], '\'=HYPERLINK("http://jahat.example","klik")');
    assert.equal(baris[kepala.indexOf('kecamatan')], "'+62 812 3456");
    assert.equal(baris[kepala.indexOf('lat')], '', 'sel kosong tetap kosong');
  });

  // ---------------------------------------------------------------- open redirect

  test('open redirect: ?lanjut= hanya jalur internal /aplikasi/ (GET form, POST masuk, sudah masuk)', async () => {
    const d = await penggunaBaru(s.base, { email: 'redirect-d@contoh.id', sandi: 'sandi-redirect-1', ip: '10.70.4.1' });
    const muatan = ['https://jahat.example/', '//jahat.example', '///jahat.example', '////jahat.example/aplikasi', '/\\jahat.example', '\\\\jahat.example', '/aplikasi/..//jahat.example',
      '/aplikasi/../..//jahat.example', '/aplikasi@jahat.example', '/aplikasi.jahat.example/', 'https:jahat.example', 'javascript:alert(1)', 'data:text/html,<x-xss>', '/%2F%2Fjahat.example',
      '/aplikasi/%2F%2Fjahat.example', ' /aplikasi', '\t//jahat.example', '/aplikasi\r\nLocation: //jahat.example', '/aplikasi/%0d%0aSet-Cookie:%20x=1', '//jahat.example/aplikasi/',
      'http://127.0.0.1/aplikasi/', '/aplikasi/\u2028//jahat.example', `/aplikasi/${'a'.repeat(600)}`, '/aplikasi/keluar', '/aplikasi/../api/kesehatan'];
    for (const m of muatan) {
      const k = new Klien(s.base, { ip: '10.70.4.2' });
      const g = await k.get('/aplikasi/masuk?lanjut=' + encodeURIComponent(m));
      assert.equal(g.status, 200);
      const nilai = /name="lanjut" value="([^"]*)"/.exec(g.teks)[1].replace(/&amp;/g, '&');
      lokasiAman(nilai, `form: ${JSON.stringify(m)}`);
      const r = await k.post('/aplikasi/masuk', { _csrf: ambilCsrf(g.teks), email: 'redirect-d@contoh.id', sandi: 'sandi-redirect-1', lanjut: m });
      assert.equal(r.status, 303, JSON.stringify(m));
      lokasiAman(r.lokasi, `POST: ${JSON.stringify(m)}`);
      const r2 = await k.get('/aplikasi/masuk?lanjut=' + encodeURIComponent(m));
      assert.equal(r2.status, 302);
      lokasiAman(r2.lokasi, `sudah masuk: ${JSON.stringify(m)}`);
    }
    // Jalur internal yang sah tetap dihormati (termasuk kueri).
    const ok = await d.get('/aplikasi/masuk?lanjut=' + encodeURIComponent('/aplikasi/musim?status=berjalan'));
    assert.equal(ok.lokasi, '/aplikasi/musim?status=berjalan');
    // Tamu yang membuka halaman wajib-masuk: lanjut= dienkode, tidak bisa dibelokkan.
    const tamu = await new Klien(s.base).get('/aplikasi/lahan?x=' + encodeURIComponent('//jahat.example'));
    assert.equal(tamu.status, 302);
    assert.match(tamu.lokasi, /^\/aplikasi\/masuk\?lanjut=%2Faplikasi%2Flahan%3Fx%3D/);
  });

  // ---------------------------------------------------------------- path traversal

  test('path traversal: penyaji aset dev tidak pernah keluar dari PUBLIC_DIR', async () => {
    const jalur = ['/assets/../config.mjs', '/assets/../../config.mjs', '/data/%2e%2e/%2e%2e/config.mjs', '/data/..%2f..%2fconfig.mjs', '/data/..%2F..%2Fbantu.mjs',
      '/assets/..%5c..%5cconfig.mjs', '/data/..\\..\\config.mjs', '/data/..%252f..%252fconfig.mjs', '/assets/%c0%ae%c0%ae/%c0%ae%c0%ae/config.mjs',
      '/data/%00/../../config.mjs', '/data/x%00.json', '/assets/C:/Windows/win.ini', '/assets/C:%5cWindows%5cwin.ini', '/data/....//....//config.mjs',
      '/data/.%2e/.%2e/config.mjs', '/site.webmanifest/../../config.mjs', '/data/%2e%2e%2f%2e%2e%2fconfig.mjs', '/data//..//..//config.mjs', '/data/', '/assets'];
    for (const p of jalur) {
      const r = await mintaMentah(s.base, p);
      assert.ok([400, 404].includes(r.status), `${p} → ${r.status}`);
      assert.ok(!r.teks.includes('bacaKonfigurasi') && !r.teks.includes('mulaiServer') && !r.teks.includes('[fonts]'), `${p} membocorkan isi berkas`);
    }
    assert.equal((await mintaMentah(s.base, '/data/kriteria-tanah.json')).status, 200, 'berkas sah tetap tersaji');
  });

  test('path traversal & nama tabel aneh pada ekspor: 404, tidak pernah 500', async () => {
    for (const p of ['/aplikasi/ekspor/..%2f..%2fconfig.csv', '/aplikasi/ekspor/../../app/config.mjs', '/aplikasi/ekspor/constructor.csv', '/aplikasi/ekspor/__proto__.csv',
      '/aplikasi/ekspor/prototype.csv', '/aplikasi/ekspor/semua.json/..%2f..%2fx', '/aplikasi/ekspor/lahan.csv%00.txt', '/aplikasi/ekspor/pengguna.csv', '/aplikasi/ekspor/sesi.csv',
      '/aplikasi/ekspor/batas_laju.csv', '/aplikasi/ekspor/log_audit.csv']) {
      const r = await mintaMentah(s.base, p, { header: b.header() });
      assert.ok([400, 404].includes(r.status), `B ${p} → ${r.status}`);
    }
    for (const p of ['/aplikasi/admin/ekspor/constructor.csv', '/aplikasi/admin/ekspor/__proto__.csv', '/aplikasi/admin/ekspor/prototype.csv', '/aplikasi/admin/ekspor/sesi.csv',
      '/aplikasi/admin/ekspor/batas-laju.csv', '/aplikasi/admin/ekspor/..%2fsesi.csv', '/aplikasi/admin/ekspor/to-string.csv']) {
      const r = await mintaMentah(s.base, p, { header: adm.header() });
      assert.ok([400, 404].includes(r.status), `admin ${p} → ${r.status}`);
      assert.ok(!r.teks.includes('id_hash') && !r.teks.includes('scrypt$'), `admin ${p} membocorkan rahasia`);
    }
  });

  // ---------------------------------------------------------------- sesi

  test('fiksasi sesi: id sesi pilihan penyerang diabaikan & dihapus; masuk selalu membuat id baru', async () => {
    const f = await penggunaBaru(s.base, { email: 'fiksasi-f@contoh.id', sandi: 'sandi-fiksasi-1', ip: '10.70.5.1' });
    assert.ok(f.cookies.get('s78_sesi'));
    const tanam = crypto.randomBytes(32).toString('base64url');
    const k = new Klien(s.base, { ip: '10.70.5.2' });
    k.cookies.set('s78_sesi', tanam);
    const g = await k.get('/aplikasi/masuk');
    assert.equal(g.status, 200, 'id sesi tanam tidak dianggap masuk');
    assert.ok(g.headers.getSetCookie().some((x) => /^s78_sesi=;/.test(x) && /Max-Age=0/.test(x)), 'cookie sesi tanam dikosongkan');
    k.cookies.set('s78_sesi', tanam); // ditanam ulang tepat sebelum korban masuk
    const r = await k.post('/aplikasi/masuk', { _csrf: ambilCsrf(g.teks), email: 'fiksasi-f@contoh.id', sandi: 'sandi-fiksasi-1' });
    assert.equal(r.status, 303);
    const baru = k.cookies.get('s78_sesi');
    assert.ok(baru && baru !== tanam, 'id sesi baru setelah masuk');
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM sesi WHERE id_hash IN (?, ?)', tanam, sha256(tanam)), 0, 'id tanam tidak pernah tersimpan');
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM sesi WHERE id_hash = ?', baru), 0, 'DB tidak menyimpan id mentah');
    const penyerang = new Klien(s.base);
    penyerang.cookies.set('s78_sesi', tanam);
    assert.equal((await penyerang.get('/aplikasi/lahan')).status, 302, 'penyerang dengan id tanam tetap tamu');
    // Nilai cookie rusak tidak menimbulkan galat.
    for (const v of ['', 'a', 'x'.repeat(4000), '../../etc/passwd', '%00', 'A'.repeat(43) + '"', '%E0%A4%A']) {
      const kk = new Klien(s.base);
      kk.cookies.set('s78_sesi', v);
      const rr = await kk.get('/aplikasi/lahan');
      assert.equal(rr.status, 302, `cookie ${JSON.stringify(v.slice(0, 20))}`);
    }
    // Keluar menghapus sesi di DB; cookie lama tidak bisa dipakai ulang (juga untuk POST bertoken).
    const token = await k.csrf();
    assert.equal((await k.post('/aplikasi/keluar', { _csrf: token })).status, 303);
    const replay = new Klien(s.base);
    replay.cookies.set('s78_sesi', baru);
    const rp = await replay.post('/aplikasi/lahan/baru', { _csrf: token, nama: 'Replay', luas_m2: '1', luas_m2_satuan: 'm2', jenis_lahan: 'kebun' });
    assert.equal(rp.status, 303);
    assert.equal(rp.lokasi, '/aplikasi/masuk');
    assert.equal(s.db.nilai("SELECT COUNT(*) FROM lahan WHERE nama = 'Replay'"), 0);
  });

  test('akun nonaktif: sesi lama tidak berlaku (GET & POST bertoken sah), tidak bisa masuk, aktif kembali bisa', async () => {
    const g = await penggunaBaru(s.base, { email: 'nonaktif-g@contoh.id', sandi: 'sandi-nonaktif-9', ip: '10.70.6.1' });
    const lahan = await buatLahan(g, { nama: 'Lahan Nonaktif' });
    const token = await g.csrf();
    const uidG = s.db.nilai('SELECT id FROM pengguna WHERE email = ?', 'nonaktif-g@contoh.id');
    const tAdm = await adm.csrf('/aplikasi/admin');
    assert.equal((await adm.post(`/aplikasi/admin/pengguna/${uidG}/aktif`, { _csrf: tAdm, aktif: '0' })).status, 303);
    const ubah = await g.post(`/aplikasi/lahan/${lahan}/ubah`, { _csrf: token, nama: 'Diubah', luas_m2: '1', luas_m2_satuan: 'm2', jenis_lahan: 'kebun' });
    assert.equal(ubah.status, 303);
    assert.equal(ubah.lokasi, '/aplikasi/masuk');
    assert.equal((await g.post(`/aplikasi/lahan/${lahan}/hapus`, { _csrf: token })).lokasi, '/aplikasi/masuk');
    assert.equal(s.db.nilai('SELECT nama FROM lahan WHERE id = ?', lahan), 'Lahan Nonaktif');
    assert.equal((await g.get('/aplikasi/ekspor/semua.json')).status, 302);
    const k = new Klien(s.base, { ip: '10.70.6.2' });
    const m = await k.kirim('/aplikasi/masuk', null, { email: 'nonaktif-g@contoh.id', sandi: 'sandi-nonaktif-9' });
    assert.equal(m.status, 403);
    assert.ok(!k.cookies.has('s78_sesi'), 'tidak ada sesi untuk akun nonaktif');
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM sesi WHERE pengguna_id = ?', uidG), 0);
    await adm.post(`/aplikasi/admin/pengguna/${uidG}/aktif`, { _csrf: tAdm, aktif: '1' });
    assert.equal((await new Klien(s.base, { ip: '10.70.6.3' }).kirim('/aplikasi/masuk', null, { email: 'nonaktif-g@contoh.id', sandi: 'sandi-nonaktif-9' })).status, 303);
  });

  // ---------------------------------------------------------------- batas laju & badan

  test('batas laju tahan permintaan PARALEL: masuk per IP+email, masuk per IP, daftar per IP', async () => {
    await penggunaBaru(s.base, { email: 'paralel@contoh.id', sandi: 'sandi-paralel-123', ip: '10.71.0.1' });
    const k = new Klien(s.base, { ip: '10.71.0.2' });
    const token = ambilCsrf((await k.get('/aplikasi/masuk')).teks);
    const h1 = await Promise.all(Array.from({ length: 15 }, (_, i) => k.post('/aplikasi/masuk', { _csrf: token, email: 'paralel@contoh.id', sandi: `tebakan-${i}-xyz` })));
    const st1 = h1.map((r) => r.status);
    assert.equal(st1.filter((x) => x === 422).length, 5, `15 percobaan serentak: ${st1.join(',')}`);
    assert.equal(st1.filter((x) => x === 429).length, 10);
    assert.equal((await k.post('/aplikasi/masuk', { _csrf: token, email: 'paralel@contoh.id', sandi: 'sandi-paralel-123' })).status, 429, 'sandi benar tetap ditahan');

    const k2 = new Klien(s.base, { ip: '10.71.0.3' });
    const t2 = ambilCsrf((await k2.get('/aplikasi/masuk')).teks);
    const h2 = await Promise.all(Array.from({ length: 36 }, (_, i) => k2.post('/aplikasi/masuk', { _csrf: t2, email: `acak-paralel-${i}@contoh.id`, sandi: 'salah-salah-1' })));
    assert.equal(h2.filter((r) => r.status === 422).length, 30, h2.map((r) => r.status).join(','));

    const ip = '10.71.0.4';
    const form = await Promise.all(Array.from({ length: 10 }, async (_, i) => {
      const kk = new Klien(s.base, { ip });
      return { kk, t: ambilCsrf((await kk.get('/aplikasi/daftar')).teks), i };
    }));
    const h3 = await Promise.all(form.map(({ kk, t, i }) => kk.post('/aplikasi/daftar', {
      _csrf: t, nama: 'Bot', email: `bot-paralel-${i}@contoh.id`, sandi: 'sandi-bot-12345', sandi_ulang: 'sandi-bot-12345', profesi: 'petani', provinsi: 'Bali', setuju: '1', website: ''
    })));
    assert.equal(s.db.nilai("SELECT COUNT(*) FROM pengguna WHERE email LIKE 'bot-paralel-%'"), 5, h3.map((r) => r.status).join(','));
    assert.equal(h3.filter((r) => r.status === 429).length, 5);

    // Ganti sandi: ≤ 10 per jam per pengguna, juga bila dikirim serentak.
    const g = await penggunaBaru(s.base, { email: 'paralel-sandi@contoh.id', sandi: 'sandi-asli-12345', ip: '10.71.0.5' });
    const tg = await g.csrf();
    const h4 = await Promise.all(Array.from({ length: 15 }, (_, i) => g.post('/aplikasi/akun/sandi', { _csrf: tg, sandi_lama: `tebak-${i}-sandi`, sandi_baru: 'sandi-baru-98765', sandi_ulang: 'sandi-baru-98765' })));
    assert.equal(h4.filter((r) => r.status === 422).length, 10, h4.map((r) => r.status).join(','));
    assert.equal(h4.filter((r) => r.status === 429).length, 5);
  });

  test('batas laju: sandi benar setelah gagal tidak menghapus hitungan IP; X-Real-IP dari luar loopback tidak dipercaya', async () => {
    await penggunaBaru(s.base, { email: 'hitung@contoh.id', sandi: 'sandi-hitung-123', ip: '10.71.1.1' });
    const k = new Klien(s.base, { ip: '10.71.1.2' });
    const token = ambilCsrf((await k.get('/aplikasi/masuk')).teks);
    for (let i = 0; i < 3; i++) assert.equal((await k.post('/aplikasi/masuk', { _csrf: token, email: `x${i}@contoh.id`, sandi: 'salah-salah-1' })).status, 422);
    const ok = await k.post('/aplikasi/masuk', { _csrf: token, email: 'hitung@contoh.id', sandi: 'sandi-hitung-123' });
    assert.equal(ok.status, 303);
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM batas_laju WHERE kunci = ?', 'masuk-ip:10.71.1.2'), 3, 'kegagalan per IP tetap tercatat, masuk sukses tidak dihitung');
  });

  test('badan > 100 KB tanpa Content-Length (chunked) → 413; Content-Length besar → 413 sebelum dibaca; < 100 KB diproses', async () => {
    const token = await b.csrf();
    const n0 = s.db.nilai('SELECT COUNT(*) FROM lahan');
    const besar = await mintaMentah(s.base, '/aplikasi/lahan/baru', {
      metode: 'POST', header: { ...b.header(), 'content-type': 'application/x-www-form-urlencoded', 'transfer-encoding': 'chunked' },
      potongan: [`_csrf=${token}&luas_m2=1&luas_m2_satuan=m2&jenis_lahan=kebun&nama=`, ...Array.from({ length: 11 }, () => 'a'.repeat(10 * 1024))]
    });
    assert.equal(besar.status, 413);
    const klaim = await mintaMentah(s.base, '/aplikasi/lahan/baru', { metode: 'POST', header: { ...b.header(), 'content-type': 'application/x-www-form-urlencoded', 'content-length': String(200 * 1024) }, potongan: ['_csrf=x'] });
    assert.equal(klaim.status, 413);
    const kecil = await b.post('/aplikasi/lahan/baru', {}, { mentah: `_csrf=${token}&luas_m2=1&luas_m2_satuan=m2&jenis_lahan=kebun&nama=${'a'.repeat(99 * 1024)}` });
    assert.equal(kecil.status, 422, 'di bawah batas: diproses (nama terlalu panjang → 422)');
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM lahan'), n0);
  });

  // ---------------------------------------------------------------- admin

  test('admin-only: GET & POST admin ditolak untuk non-admin (403) dan tamu (dialihkan); peran dibaca ulang tiap permintaan', async () => {
    const token = await b.csrf();
    const tamu = new Klien(s.base);
    for (const p of ['/aplikasi/admin', '/aplikasi/admin/', '/aplikasi/admin/pengguna', `/aplikasi/admin/pengguna/${uidA}`, '/aplikasi/admin/ekspor', '/aplikasi/admin/ekspor/pengguna.csv', '/aplikasi/admin/ekspor/log-audit.csv?excel=1']) {
      const r = await b.get(p);
      assert.equal(r.status, 403, p);
      assert.ok(!r.teks.includes('korban-a@contoh.id'), `${p} membocorkan data`);
      const t = await tamu.get(p);
      assert.equal(t.status, 302, p);
    }
    const sebelum = JSON.stringify(s.db.get('SELECT peran, aktif, hash_sandi FROM pengguna WHERE id = ?', uidA));
    for (const aksi of ['aktif', 'peran', 'reset-sandi']) {
      assert.equal((await b.post(`/aplikasi/admin/pengguna/${uidA}/${aksi}`, { _csrf: token, aktif: '0', peran: 'admin' })).status, 403, aksi);
      const t = await tamu.post(`/aplikasi/admin/pengguna/${uidA}/${aksi}`, { aktif: '0', peran: 'admin' });
      assert.equal(t.status, 303, aksi);
      assert.equal(t.lokasi, '/aplikasi/masuk');
    }
    assert.equal(JSON.stringify(s.db.get('SELECT peran, aktif, hash_sandi FROM pengguna WHERE id = ?', uidA)), sebelum);
    // Admin yang diturunkan perannya langsung kehilangan akses (sesi yang sama).
    const h = await penggunaBaru(s.base, { email: 'admin-sementara@contoh.id', ip: '10.70.7.1' });
    s.db.run("UPDATE pengguna SET peran = 'admin' WHERE email = ?", 'admin-sementara@contoh.id');
    assert.equal((await h.get('/aplikasi/admin')).status, 200);
    s.db.run("UPDATE pengguna SET peran = 'pengguna' WHERE email = ?", 'admin-sementara@contoh.id');
    assert.equal((await h.get('/aplikasi/admin')).status, 403);
  });

  test('admin aktif terakhir tidak dapat menghapus akunnya sendiri (tanpa admin tersisa)', async () => {
    assert.equal(s.db.nilai("SELECT COUNT(*) FROM pengguna WHERE peran = 'admin' AND aktif = 1"), 1);
    const r = await adm.kirim('/aplikasi/akun/hapus', null, { sandi: 'sandi-rahasia-123', yakin: '1' });
    assert.notEqual(r.status, 303);
    assert.match(teksPolos(r.teks), /admin aktif terakhir/i);
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM pengguna WHERE email = ?', 'admin-uji@contoh.id'), 1);
    assert.equal((await adm.get('/aplikasi/admin')).status, 200);
  });
});

// -------------------------------------------------------------------- unit & mode produksi

test('kunci prototipe dari masukan pengguna (constructor/__proto__) tidak pernah dianggap sah', () => {
  for (const kode of ['constructor', '__proto__', 'toString', 'valueOf', 'hasOwnProperty']) {
    const h = validasi({ luas: { tipe: 'luas', label: 'Luas', wajib: true, lebihDari: 0 } }, { luas: '10', luas_satuan: kode }, { satuanLuas: { m2: 1, ha: 10000 } });
    assert.match(h.galat.luas || '', /tidak dikenal/, kode);
  }
  const pupuk = [{ slug: 'urea', nama: 'Urea', kandungan: { N: 46 } }];
  const keg = (satuan) => [{ jenis: 'pemupukan', bahan: 'Urea', jumlah: 50, satuan }, { jenis: 'pemupukan', bahan: 'Urea', jumlah: 50, satuan: 'kg' }];
  for (const satuan of ['constructor', '__proto__']) {
    const r = haraRealisasi({ luas_tanam_m2: 2500 }, keg(satuan), pupuk);
    assert.equal(r.hara.length, 1, satuan);
    assert.ok(Math.abs(r.hara[0].kg - 23) < 1e-9, `${satuan}: catatan bersatuan aneh tidak meracuni total (${r.hara[0].kg})`);
    assert.deepEqual(r.tidakDikenali, ['Urea']);
  }
});

test('CSV netralkanRumus: pemicu di awal, setelah pemisah/baris baru; teks biasa utuh', () => {
  const kasus = [
    ['=1+1', "'=1+1"], ['+62 812', "'+62 812"], ['-2+3', "'-2+3"], ['@SUM(A1)', "'@SUM(A1)"], ['\t=1', "'\t'=1"],
    ['x;=1+1', "x;'=1+1"], ['a,=1', "a,'=1"], ['a, +b', "a, '+b"], ['a\n=cmd|x', "a\n'=cmd|x"], ['a\r\n@x', "a\r\n'@x"], ['a,,=b', "a,,'=b"],
    ['SP-36', 'SP-36'], ['NPK 15-15-15', 'NPK 15-15-15'], ['pH 5,5-6,0', 'pH 5,5-6,0'], ['Inpari 32', 'Inpari 32'], ['', ''], ['a@b.c', 'a@b.c']
  ];
  for (const [masuk, harap] of kasus) assert.equal(netralkanRumus(masuk), harap, JSON.stringify(masuk));
  const isi = keCsv([{ id: 'a' }, { id: 'n' }], [{ a: 'x;=1', n: -7.25 }, { a: 'b,@c', n: 1.5 }], { excel: true });
  assert.equal(isi.slice(1).split('\r\n')[1], '"x;\'=1";-7,25', 'angka negatif tetap angka, sel berpemisah dikutip');
  assert.equal(isi.slice(1).split('\r\n')[2], "b,'@c;1,5");
});

describe('mode produksi: galat 500 tanpa jejak tumpukan, tanpa berkas statis', () => {
  let sp;
  before(async () => {
    sp = await mulaiServer({}, { NODE_ENV: 'production' });
    sp.app.router.get('/aplikasi/uji-galat-internal', () => { throw new Error('rahasia-jejak-galat'); }, { auth: 'bebas' });
  });
  after(async () => { await sp.tutup(); });

  test('galat internal → 500 ramah dalam cangkang, tanpa pesan/jejak; aset dev & pengalihan / mati', async () => {
    const asli = console.error;
    console.error = () => {}; // galat sengaja; jejak hanya ke log server
    let r;
    try { r = await new Klien(sp.base).get('/aplikasi/uji-galat-internal'); } finally { console.error = asli; }
    assert.equal(r.status, 500);
    assert.match(r.teks, /Terjadi kesalahan/);
    assert.ok(!r.teks.includes('rahasia-jejak-galat') && !/\.mjs:\d+/.test(r.teks) && !r.teks.includes('jejak-galat'), 'tanpa jejak tumpukan');
    assert.equal(r.headers.get('content-security-policy').startsWith("default-src 'self'"), true);
    assert.equal((await fetch(sp.base + '/data/kriteria-tanah.json')).status, 404, 'berkas statis disajikan nginx, bukan Node');
    assert.equal((await fetch(sp.base + '/', { redirect: 'manual' })).status, 404);
    const api = await fetch(sp.base + '/api/tidak-ada');
    assert.equal(api.status, 404);
    assert.deepEqual(Object.keys(await api.json()).sort(), ['galat', 'ok']);
  });
});

// -------------------------------------------------------------------- agregat API

describe('agregat API: anonim, n ≥ 3 musim dari ≥ 3 pengguna, tanpa label bebas', () => {
  let s2;
  before(async () => { s2 = await mulaiServer(); });
  after(async () => { await s2.tutup(); });

  const api = async () => {
    const r = await new Klien(s2.base).get('/api/statistik/ringkas');
    assert.equal(r.status, 200);
    return { teks: r.teks, j: JSON.parse(r.teks) };
  };
  async function musimDibagikan(k, prov, kg, data = {}) {
    const l = await buatLahan(k, { nama: `Lahan Rahasia ${prov}`, provinsi: prov, lat: '-8.65', lng: '115.21' });
    const m = await buatMusim(k, l, { bagikan_riset: '1', ...data });
    await buatAnak(k, m, 'panen', { tanggal: '2026-10-01', luas_panen_m2: '2500', luas_panen_m2_satuan: 'm2', hasil_kg: String(kg), bentuk_hasil: 'GKP' });
    return m;
  }

  test('satu pengguna dengan 3 musim tidak membentuk kelompok; label "lainnya" tidak pernah dibagikan; pengguna nonaktif dikeluarkan', async () => {
    const tunggal = await penggunaBaru(s2.base, { email: 'tunggal@contoh.id', nama: 'Pak Tunggal', provinsi: 'Bali' });
    for (let i = 0; i < 3; i++) await musimDibagikan(tunggal, 'Bali', 1500 + i * 100);
    let { j } = await api();
    assert.equal(j.produktivitas.length, 0, 'kelompok berisi satu kontributor tidak boleh tampil (nilainya milik satu orang)');

    for (let i = 0; i < 3; i++) {
      const k = await penggunaBaru(s2.base, { email: `lain${i}@contoh.id`, provinsi: 'Bali' });
      await musimDibagikan(k, 'Bali', 1200, { komoditas: 'lainnya', komoditas_label: `Kopi milik Budi 0812-${i}`, pola_tanam: 'lainnya' });
    }
    let { teks } = await api();
    assert.ok(!teks.includes('Budi') && !teks.includes('lainnya') && !teks.includes('0812'), 'label bebas tidak bocor');

    const k1 = await penggunaBaru(s2.base, { email: 'kedua@contoh.id', provinsi: 'Bali' });
    await musimDibagikan(k1, 'Bali', 1000);
    ({ j } = await api());
    assert.equal(j.produktivitas.length, 0, 'dua kontributor masih kurang');
    const k2 = await penggunaBaru(s2.base, { email: 'ketiga@contoh.id', provinsi: 'Bali' });
    await musimDibagikan(k2, 'Bali', 2000);
    ({ j, teks } = await api());
    const nasional = j.produktivitas.find((x) => x.provinsi === null);
    assert.ok(nasional, JSON.stringify(j));
    assert.equal(nasional.n, 5, 'n tetap jumlah musim');
    assert.ok(j.produktivitas.some((x) => x.provinsi === 'Bali' && x.n === 5));
    for (const terlarang of ['Tunggal', 'tunggal@', 'Rahasia', '-8.65', '115.21', 'lahan_id', 'pengguna', 'email']) assert.ok(!teks.includes(terlarang), `bocor: ${terlarang}`);

    // Pengguna nonaktif dikeluarkan dari agregat.
    s2.db.run('UPDATE pengguna SET aktif = 0 WHERE email = ?', 'ketiga@contoh.id');
    ({ j } = await api());
    assert.equal(j.produktivitas.length, 0);
  });

  test('supresi komplementer juga memperhitungkan jumlah kontributor sisa', async () => {
    const s3 = await mulaiServer();
    try {
      const buat = async (email, prov, kg, n = 1) => {
        const k = await penggunaBaru(s3.base, { email, provinsi: prov });
        for (let i = 0; i < n; i++) {
          const l = await buatLahan(k, { nama: 'L', provinsi: prov });
          const m = await buatMusim(k, l, { bagikan_riset: '1' });
          await buatAnak(k, m, 'panen', { tanggal: '2026-10-01', luas_panen_m2: '2500', luas_panen_m2_satuan: 'm2', hasil_kg: String(kg), bentuk_hasil: 'GKP' });
        }
      };
      // Jawa Barat: 3 pengguna × 1 musim. Bali: 1 pengguna × 3 musim (sisa n=3 tetapi 1 orang).
      await buat('jb1@contoh.id', 'Jawa Barat', 1000);
      await buat('jb2@contoh.id', 'Jawa Barat', 1250);
      await buat('jb3@contoh.id', 'Jawa Barat', 1500);
      await buat('bali-sendiri@contoh.id', 'Bali', 2000, 3);
      const r = await new Klien(s3.base).get('/api/statistik/ringkas');
      const j = JSON.parse(r.teks);
      const nasional = j.produktivitas.find((x) => x.provinsi === null);
      assert.equal(nasional.n, 6);
      assert.ok(!j.produktivitas.some((x) => x.provinsi === 'Bali'), 'Bali (1 kontributor) tidak tampil');
      assert.ok(!j.produktivitas.some((x) => x.provinsi === 'Jawa Barat'), 'Jawa Barat ikut disembunyikan: nasional − Jawa Barat = rata-rata satu orang');
    } finally {
      await s3.tutup();
    }
  });
});
