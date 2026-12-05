// IDOR: pengguna B tidak dapat membaca/mengubah/menghapus data milik A (selalu 404).
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mulaiServer, penggunaBaru, buatLahan, buatMusim, buatAnak } from './bantu.mjs';

let s;
let a;
let b;
const id = {};

describe('otorisasi: IDOR antarpengguna', () => {
  before(async () => {
    s = await mulaiServer();
    a = await penggunaBaru(s.base, { email: 'pemilik-a@contoh.id', ip: '10.30.0.1' });
    b = await penggunaBaru(s.base, { email: 'penyusup-b@contoh.id', ip: '10.30.0.2' });
    id.lahan = await buatLahan(a, { nama: 'Sawah Rahasia A' });
    const uji = await a.kirim(`/aplikasi/lahan/${id.lahan}/uji-tanah/baru`, null, { tanggal: '2026-09-01', metode: 'lab', ph_h2o: '5,1' });
    assert.equal(uji.status, 303);
    id.uji = s.db.nilai('SELECT MAX(id) FROM uji_tanah');
    id.musim = await buatMusim(a, id.lahan);
    await buatAnak(a, id.musim, 'kegiatan', { tanggal: '2026-07-01', jenis: 'tanam', biaya_rp: '500000' });
    id.kegiatan = s.db.nilai('SELECT MAX(id) FROM kegiatan');
    await buatAnak(a, id.musim, 'opt', { tanggal: '2026-07-15', jenis_opt: 'hama', nama_opt: 'Tikus sawah' });
    id.opt = s.db.nilai('SELECT MAX(id) FROM pengamatan_opt');
    await buatAnak(a, id.musim, 'panen', { tanggal: '2026-10-01', luas_panen_m2: '2500', hasil_kg: '1500', bentuk_hasil: 'GKP' });
    id.panen = s.db.nilai('SELECT MAX(id) FROM panen');
  });
  after(async () => { await s.tutup(); });

  function potret() {
    return JSON.stringify({
      lahan: s.db.get('SELECT nama, luas_m2 FROM lahan WHERE id = ?', id.lahan),
      uji: s.db.get('SELECT ph_h2o FROM uji_tanah WHERE id = ?', id.uji),
      musim: s.db.get('SELECT status, luas_tanam_m2 FROM musim_tanam WHERE id = ?', id.musim),
      kegiatan: s.db.get('SELECT biaya_rp FROM kegiatan WHERE id = ?', id.kegiatan),
      opt: s.db.get('SELECT nama_opt FROM pengamatan_opt WHERE id = ?', id.opt),
      panen: s.db.get('SELECT hasil_kg FROM panen WHERE id = ?', id.panen),
      n: s.db.get('SELECT (SELECT COUNT(*) FROM uji_tanah) AS u, (SELECT COUNT(*) FROM musim_tanam) AS m, (SELECT COUNT(*) FROM kegiatan) AS k, (SELECT COUNT(*) FROM pengamatan_opt) AS o, (SELECT COUNT(*) FROM panen) AS p')
    });
  }

  test('B tidak dapat MEMBACA data A (404)', async () => {
    const jalur = [
      `/aplikasi/lahan/${id.lahan}`, `/aplikasi/lahan/${id.lahan}/ubah`, `/aplikasi/lahan/${id.lahan}/hapus`,
      `/aplikasi/lahan/${id.lahan}/uji-tanah/baru`, `/aplikasi/lahan/${id.lahan}/musim/baru`,
      `/aplikasi/uji-tanah/${id.uji}`, `/aplikasi/uji-tanah/${id.uji}/ubah`, `/aplikasi/uji-tanah/${id.uji}/hapus`,
      `/aplikasi/musim/${id.musim}`, `/aplikasi/musim/${id.musim}/ubah`, `/aplikasi/musim/${id.musim}/hapus`,
      `/aplikasi/musim/${id.musim}/kegiatan/baru`, `/aplikasi/musim/${id.musim}/opt/baru`, `/aplikasi/musim/${id.musim}/panen/baru`,
      `/aplikasi/kegiatan/${id.kegiatan}/ubah`, `/aplikasi/kegiatan/${id.kegiatan}/hapus`,
      `/aplikasi/opt/${id.opt}/ubah`, `/aplikasi/opt/${id.opt}/hapus`,
      `/aplikasi/panen/${id.panen}/ubah`, `/aplikasi/panen/${id.panen}/hapus`
    ];
    for (const p of jalur) {
      const r = await b.get(p);
      assert.equal(r.status, 404, `GET ${p} → ${r.status}`);
      assert.ok(!r.teks.includes('Sawah Rahasia A'), `GET ${p} membocorkan nama lahan`);
    }
    // A sendiri bisa membuka semuanya.
    for (const p of jalur) assert.equal((await a.get(p)).status, 200, `A: GET ${p}`);
    // Daftar & laporan B tidak memuat data A.
    for (const p of ['/aplikasi/lahan', '/aplikasi/musim', '/aplikasi/laporan', '/aplikasi/', '/aplikasi/ekspor']) {
      const r = await b.get(p);
      assert.equal(r.status, 200, p);
      assert.ok(!r.teks.includes('Sawah Rahasia A'), `${p} membocorkan data A`);
    }
  });

  test('B tidak dapat MENGUBAH atau MENGHAPUS data A (404, data utuh)', async () => {
    const sebelum = potret();
    const token = await b.csrf();
    const kirim = (p, data = {}) => b.post(p, { _csrf: token, ...data });
    const percobaan = [
      [`/aplikasi/lahan/${id.lahan}/ubah`, { nama: 'Diretas', luas_m2: '1', luas_m2_satuan: 'm2', jenis_lahan: 'kebun' }],
      [`/aplikasi/lahan/${id.lahan}/hapus`],
      [`/aplikasi/lahan/${id.lahan}/uji-tanah/baru`, { tanggal: '2026-09-02', metode: 'lab', ph_h2o: '7' }],
      [`/aplikasi/lahan/${id.lahan}/musim/baru`, { komoditas: 'padi-sawah', luas_tanam_m2: '10', status: 'rencana' }],
      [`/aplikasi/uji-tanah/${id.uji}/ubah`, { tanggal: '2026-09-01', metode: 'lab', ph_h2o: '9' }],
      [`/aplikasi/uji-tanah/${id.uji}/hapus`],
      [`/aplikasi/musim/${id.musim}/ubah`, { komoditas: 'padi-sawah', luas_tanam_m2: '1', status: 'gagal' }],
      [`/aplikasi/musim/${id.musim}/status`, { status: 'gagal' }],
      [`/aplikasi/musim/${id.musim}/hapus`],
      [`/aplikasi/musim/${id.musim}/kegiatan/baru`, { tanggal: '2026-07-02', jenis: 'lainnya', biaya_rp: '1' }],
      [`/aplikasi/musim/${id.musim}/opt/baru`, { tanggal: '2026-07-02', jenis_opt: 'hama', nama_opt: 'X' }],
      [`/aplikasi/musim/${id.musim}/panen/baru`, { tanggal: '2026-10-02', luas_panen_m2: '1', hasil_kg: '1', bentuk_hasil: 'GKP' }],
      [`/aplikasi/kegiatan/${id.kegiatan}/ubah`, { tanggal: '2026-07-01', jenis: 'tanam', biaya_rp: '999' }],
      [`/aplikasi/kegiatan/${id.kegiatan}/hapus`],
      [`/aplikasi/opt/${id.opt}/ubah`, { tanggal: '2026-07-15', jenis_opt: 'hama', nama_opt: 'Diretas' }],
      [`/aplikasi/opt/${id.opt}/hapus`],
      [`/aplikasi/panen/${id.panen}/ubah`, { tanggal: '2026-10-01', luas_panen_m2: '2500', hasil_kg: '1', bentuk_hasil: 'GKP' }],
      [`/aplikasi/panen/${id.panen}/hapus`]
    ];
    for (const [p, data] of percobaan) {
      const r = await kirim(p, data);
      assert.equal(r.status, 404, `POST ${p} → ${r.status}`);
    }
    assert.equal(potret(), sebelum, 'data A tidak berubah');
    // Id yang tidak ada sama sekali juga 404 (tidak bisa dibedakan dari milik orang lain).
    assert.equal((await b.get('/aplikasi/lahan/999999')).status, 404);
    assert.equal((await b.get('/aplikasi/panen/999999/ubah')).status, 404);
  });

  test('ekspor B tidak memuat data A', async () => {
    for (const t of ['lahan', 'uji-tanah', 'musim', 'kegiatan', 'opt', 'panen']) {
      const r = await b.get(`/aplikasi/ekspor/${t}.csv`);
      assert.equal(r.status, 200, t);
      assert.equal(r.teks.trim().split('\r\n').length, 1, `${t}.csv B hanya berisi kepala kolom`);
    }
    const j = JSON.parse((await b.get('/aplikasi/ekspor/semua.json')).teks);
    assert.equal(j.lahan.length, 0);
    assert.equal(j.pengguna.email, 'penyusup-b@contoh.id');
  });
});
