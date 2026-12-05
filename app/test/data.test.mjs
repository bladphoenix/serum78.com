// Validasi field lewat HTTP, ringkasan musim, ekspor CSV/JSON, agregat API, hapus akun.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mulaiServer, Klien, penggunaBaru, buatLahan, buatMusim, buatAnak, teksPolos } from './bantu.mjs';

let s;
describe('data: validasi, ringkasan, ekspor, API, hapus akun', () => {
  before(async () => { s = await mulaiServer(); });
  after(async () => { await s.tutup(); });

  test('validasi lahan: galat per field + isian diisi ulang; format angka Indonesia diterima', async () => {
    const k = await penggunaBaru(s.base, { ip: '10.40.0.1' });
    const r = await k.kirim('/aplikasi/lahan/baru', null, { nama: '', luas_m2: '-5', luas_m2_satuan: 'm2', jenis_lahan: 'bulan', lat: '-7.2', lng: '', ketinggian_mdpl: 'tinggi', catatan: 'Catatan saya', provinsi: 'Atlantis' });
    assert.equal(r.status, 422);
    const t = teksPolos(r.teks);
    assert.match(t, /Nama lahan wajib diisi/);
    assert.match(t, /Luas lahan harus lebih dari 0/);
    assert.match(t, /Pilihan jenis lahan tidak valid/);
    assert.match(t, /Ketinggian harus berupa angka/);
    assert.match(t, /Pilihan provinsi tidak valid/);
    assert.match(r.teks, /aria-invalid="true"/);
    assert.match(r.teks, />Catatan saya<\/textarea>/);
    assert.match(r.teks, /value="-5"/);
    const koordinat = await k.kirim('/aplikasi/lahan/baru', null, { nama: 'Koordinat', luas_m2: '1', luas_m2_satuan: 'm2', jenis_lahan: 'kebun', lat: '-7.2' });
    assert.match(teksPolos(koordinat.teks), /Isi lintang dan bujur sekaligus/);
    const panjang = await k.kirim('/aplikasi/lahan/baru', null, { nama: 'x'.repeat(121), luas_m2: '1', luas_m2_satuan: 'm2', jenis_lahan: 'kebun' });
    assert.match(teksPolos(panjang.teks), /Nama lahan maksimal 120 karakter/);
    const id = await buatLahan(k, { nama: 'Kebun Bata', luas_m2: '1.250,5', luas_m2_satuan: 'm2', lat: '-7,25', lng: '110.408329', jenis_tanah: 'Tanah endapan' });
    const l = s.db.get('SELECT luas_m2, lat, lng, jenis_tanah FROM lahan WHERE id = ?', id);
    assert.deepEqual([l.luas_m2, l.lat, l.lng, l.jenis_tanah], [1250.5, -7.25, 110.408329, 'aluvial']);
    const idBata = await buatLahan(k, { nama: 'Sawah 100 bata', luas_m2: '100', luas_m2_satuan: 'bata' });
    assert.equal(s.db.nilai('SELECT luas_m2 FROM lahan WHERE id = ?', idBata), 1400);
  });

  test('validasi musim/panen/uji tanah: tanggal, enum, rentang, lintas-field', async () => {
    const k = await penggunaBaru(s.base, { ip: '10.40.0.2' });
    const lahan = await buatLahan(k, { luas_m2: '1000' });
    const m = await k.kirim(`/aplikasi/lahan/${lahan}/musim/baru`, null, { komoditas: 'padi-sawah', luas_tanam_m2: '2000', luas_tanam_m2_satuan: 'm2', status: 'berjalan', pola_tanam: 'baris-75x20', tanggal_semai: '2026-07-01', tanggal_tanam: '2026-06-01' });
    assert.equal(m.status, 422);
    const t = teksPolos(m.teks);
    assert.match(t, /tidak boleh melebihi luas lahan/);
    assert.match(t, /bukan pilihan untuk Padi sawah/);
    assert.match(t, /tidak boleh sebelum tanggal semai/);
    const lain = await k.kirim(`/aplikasi/lahan/${lahan}/musim/baru`, null, { komoditas: 'lainnya', luas_tanam_m2: '500', luas_tanam_m2_satuan: 'm2', status: 'rencana' });
    assert.match(teksPolos(lain.teks), /Tulis nama komoditas/);
    const komSalah = await k.kirim(`/aplikasi/lahan/${lahan}/musim/baru`, null, { komoditas: 'ganja', luas_tanam_m2: '500', status: 'rencana' });
    assert.match(teksPolos(komSalah.teks), /Pilihan komoditas tidak valid/);
    const musim = await buatMusim(k, lahan, { luas_tanam_m2: '1000' });
    const p = await k.kirim(`/aplikasi/musim/${musim}/panen/baru`, null, { tanggal: '2026-02-30', luas_panen_m2: '1500', luas_panen_m2_satuan: 'm2', hasil_kg: 'banyak', bentuk_hasil: 'GKP', kadar_air_persen: '100', ubinan_luas_m2: '6,25', terjual_kg: '5' });
    assert.equal(p.status, 422);
    const tp = teksPolos(p.teks);
    assert.match(tp, /Tanggal panen tidak valid/);
    assert.match(tp, /Hasil harus berupa angka/);
    assert.match(tp, /Kadar air harus kurang dari 100/);
    const p2 = await k.kirim(`/aplikasi/musim/${musim}/panen/baru`, null, { tanggal: '2026-10-01', luas_panen_m2: '1500', luas_panen_m2_satuan: 'm2', hasil_kg: '10', bentuk_hasil: 'GKP', ubinan_luas_m2: '6,25', terjual_kg: '50' });
    const tp2 = teksPolos(p2.teks);
    assert.match(tp2, /Luas panen tidak boleh melebihi luas tanam/);
    assert.match(tp2, /Isi luas dan bobot ubinan sekaligus/);
    assert.match(tp2, /Jumlah terjual tidak boleh melebihi hasil panen/);
    const u = await k.kirim(`/aplikasi/lahan/${lahan}/uji-tanah/baru`, null, { tanggal: '2026-09-01', metode: 'lab' });
    assert.match(teksPolos(u.teks), /Isi minimal satu hasil pengukuran/);
    const u2 = await k.kirim(`/aplikasi/lahan/${lahan}/uji-tanah/baru`, null, { tanggal: '2026-09-01', metode: 'lab', ph_h2o: '15', pasir: '50', debu: '50', liat: '50' });
    assert.match(teksPolos(u2.teks), /maksimal 14/);
    assert.match(teksPolos(u2.teks), /sekitar 100%/);
    const k2 = await k.kirim(`/aplikasi/musim/${musim}/kegiatan/baru`, null, { tanggal: '2026-07-01', jenis: 'pemupukan', jumlah: '50', biaya_rp: '-1' });
    assert.match(teksPolos(k2.teks), /Biaya minimal 0/);
    assert.match(teksPolos(k2.teks), /Isi satuan/);
  });

  test('ringkasan musim lewat HTTP: produktivitas, GKG, ubinan, R/C, BEP', async () => {
    const k = await penggunaBaru(s.base, { ip: '10.40.0.3' });
    const lahan = await buatLahan(k, { luas_m2: '2500' });
    const musim = await buatMusim(k, lahan, { luas_tanam_m2: '2500' });
    await buatAnak(k, musim, 'kegiatan', { tanggal: '2026-06-18', jenis: 'olah-tanah', biaya_rp: 'Rp1.000.000', tenaga_kerja_hok: '10' });
    await buatAnak(k, musim, 'kegiatan', { tanggal: '2026-06-28', jenis: 'pemupukan', bahan: 'Urea', jumlah: '50', satuan: 'kg', biaya_rp: '2.500.000', tenaga_kerja_hok: '15' });
    await buatAnak(k, musim, 'kegiatan', { tanggal: '2026-07-10', jenis: 'penyemprotan', biaya_rp: '1500000' });
    await buatAnak(k, musim, 'panen', { tanggal: '2026-10-05', luas_panen_m2: '0,25', luas_panen_m2_satuan: 'ha', hasil_kg: '1.500', bentuk_hasil: 'GKP', kadar_air_persen: '25', ubinan_luas_m2: '6,25', ubinan_kg: '4', harga_per_kg: '6.000' });
    const r = await k.get(`/aplikasi/musim/${musim}`);
    assert.equal(r.status, 200);
    const t = teksPolos(r.teks);
    for (const pola of [/Total biaya Rp5\.000\.000/, /Total tenaga kerja 25 HOK/, /Produktivitas 6,00 t\/ha/, /Setara GKG 14% 1\.308 kg · 5,23 t\/ha/, /Produktivitas ubinan 6,40 t\/ha/,
      /Penerimaan Rp9\.000\.000/, /Keuntungan Rp4\.000\.000/, /R\/C 1,80/, /BEP harga \(biaya per kg\) Rp3\.333\/kg/, /BEP produksi 833 kg/, /53\.333 rumpun/, /N 23 kg · 92 kg\/ha/]) {
      assert.match(t, pola);
    }
    const lap = teksPolos((await k.get('/aplikasi/laporan')).teks);
    assert.match(lap, /Padi sawah 1 1 6,00 1\.500 kg Rp3\.333 Rp4\.000\.000 1,80/);
  });

  test('ekspor CSV hanya data sendiri; BOM, mode Excel, JSON tanpa hash sandi', async () => {
    const a = await penggunaBaru(s.base, { ip: '10.40.0.4', email: 'ekspor-a@contoh.id' });
    const b = await penggunaBaru(s.base, { ip: '10.40.0.5', email: 'ekspor-b@contoh.id' });
    const la = await buatLahan(a, { nama: 'Lahan Milik A', luas_m2: '1234,5' });
    await buatLahan(b, { nama: 'Lahan Milik B' });
    const ma = await buatMusim(a, la, { luas_tanam_m2: '1000' });
    await buatAnak(a, ma, 'panen', { tanggal: '2026-10-01', luas_panen_m2: '1000', luas_panen_m2_satuan: 'm2', hasil_kg: '600', bentuk_hasil: 'GKG', harga_per_kg: '7000' });
    const csv = await a.get('/aplikasi/ekspor/lahan.csv');
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-type'), /^text\/csv/);
    assert.match(csv.headers.get('content-disposition'), /attachment; filename="serum78-lahan-\d{4}-\d{2}-\d{2}\.csv"/);
    // Response.text() membuang BOM, jadi periksa byte mentah.
    const mentah = Buffer.from(await (await fetch(s.base + '/aplikasi/ekspor/lahan.csv', { headers: a.header() })).arrayBuffer());
    assert.deepEqual([...mentah.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'CSV diawali BOM UTF-8');
    assert.ok(csv.teks.includes('Lahan Milik A'));
    assert.ok(!csv.teks.includes('Lahan Milik B'));
    assert.match(csv.teks, /,1234\.5,/);
    const excel = await a.get('/aplikasi/ekspor/lahan.csv?excel=1');
    assert.match(excel.teks.split('\r\n')[0], /^id;nama;luas_m2;/);
    assert.match(excel.teks, /;1234,5;/);
    const musim = await a.get('/aplikasi/ekspor/musim.csv');
    assert.match(musim.teks.split('\r\n')[0], /produktivitas_t_ha/);
    assert.match(musim.teks, /,600,1000,6,/);
    assert.equal((await a.get('/aplikasi/ekspor/sesi.csv')).status, 404);
    const j = await a.get('/aplikasi/ekspor/semua.json');
    const data = JSON.parse(j.teks);
    assert.equal(data.pengguna.email, 'ekspor-a@contoh.id');
    assert.equal(data.lahan.length, 1);
    assert.equal(data.lahan[0].musim_tanam[0].panen[0].hasil_kg, 600);
    assert.ok(!j.teks.includes('hash_sandi') && !j.teks.includes('scrypt$'), 'tanpa hash sandi');
    assert.ok(!j.teks.includes('Lahan Milik B'));
  });

  test('API agregat: hanya musim dibagikan, n ≥ 3 per kelompok, tanpa identitas', async () => {
    const buat = async (prov, kg, bagikan = '1', email) => {
      const k = await penggunaBaru(s.base, { provinsi: prov, email, nama: `Rahasia ${email || prov}` });
      const l = await buatLahan(k, { nama: `Lahan Rahasia ${prov}`, provinsi: prov, lat: '-6.9', lng: '107.6' });
      const m = await buatMusim(k, l, { bagikan_riset: bagikan, luas_tanam_m2: '1000' });
      await buatAnak(k, m, 'panen', { tanggal: '2026-10-01', luas_panen_m2: '1000', luas_panen_m2_satuan: 'm2', hasil_kg: String(kg), bentuk_hasil: 'GKP' });
      return k;
    };
    const api = async () => {
      const r = await new Klien(s.base).get('/api/statistik/ringkas');
      assert.equal(r.status, 200);
      assert.equal(r.headers.get('access-control-allow-origin'), '*');
      assert.match(r.headers.get('cache-control'), /max-age=600/);
      return { r, j: JSON.parse(r.teks) };
    };
    // Dua musim dibagikan di Jawa Barat → di bawah ambang.
    await buat('Jawa Barat', 500, '1', 'jb1@contoh.id');
    await buat('Jawa Barat', 600, '1', 'jb2@contoh.id');
    await buat('Jawa Barat', 9999, '0', 'jb-tidak@contoh.id'); // tidak dibagikan
    let { j } = await api();
    assert.equal(j.produktivitas.length, 0, 'kelompok < 3 tidak tampil');
    await buat('Jawa Barat', 700, '1', 'jb3@contoh.id');
    ({ j } = await api());
    const nasional = j.produktivitas.find((x) => x.provinsi === null);
    assert.deepEqual([nasional.komoditas, nasional.n, nasional.rata_t_ha, nasional.median_t_ha], ['Padi sawah (GKP)', 3, 6, 6]);
    assert.ok(j.produktivitas.some((x) => x.provinsi === 'Jawa Barat' && x.n === 3));
    // Satu musim di Bali: kelompok Bali (n=1) disembunyikan, dan karena sisa 1 musim bisa dihitung dari
    // selisih, kelompok Jawa Barat ikut disembunyikan (supresi komplementer).
    await buat('Bali', 800, '1', 'bali1@contoh.id');
    ({ j } = await api());
    assert.ok(j.produktivitas.every((x) => x.n >= 3), 'semua kelompok n ≥ 3');
    assert.equal(j.produktivitas.find((x) => x.provinsi === null).n, 4);
    assert.ok(!j.produktivitas.some((x) => x.provinsi === 'Bali'));
    assert.ok(!j.produktivitas.some((x) => x.provinsi === 'Jawa Barat'), 'supresi komplementer');
    await buat('Bali', 900, '1', 'bali2@contoh.id');
    await buat('Bali', 1000, '1', 'bali3@contoh.id');
    const { r, j: akhir } = await api();
    assert.equal(akhir.total, 6);
    assert.deepEqual(akhir.produktivitas.filter((x) => x.provinsi).map((x) => [x.provinsi, x.n]).sort(), [['Bali', 3], ['Jawa Barat', 3]]);
    // Tanpa identitas: kunci terbatas, tidak ada nama/email/koordinat/id.
    const kunciIzin = new Set(['komoditas', 'slug', 'bentuk', 'provinsi', 'n', 'rata_t_ha', 'median_t_ha']);
    for (const x of akhir.produktivitas) for (const kunci of Object.keys(x)) assert.ok(kunciIzin.has(kunci), `kunci terlarang: ${kunci}`);
    assert.deepEqual(Object.keys(akhir).sort(), ['diperbarui', 'n_minimum', 'produktivitas', 'total']);
    for (const terlarang of ['@contoh.id', 'Rahasia', 'Lahan Rahasia', '-6.9', '107.6', '"id"', 'lahan_id', 'pengguna']) assert.ok(!r.teks.includes(terlarang), `bocor: ${terlarang}`);
    const pre = await fetch(s.base + '/api/statistik/ringkas', { method: 'OPTIONS' });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('access-control-allow-origin'), '*');
    const post = await fetch(s.base + '/api/statistik/ringkas', { method: 'POST' });
    assert.equal(post.status, 405);
    const sehat = await fetch(s.base + '/api/kesehatan');
    assert.deepEqual(await sehat.json(), { ok: true, versi: s.konfig.versi });
  });

  test('musim dengan komoditas yang sudah tidak ada di data situs tetap bisa dibuka & diubah', async () => {
    const k = await penggunaBaru(s.base, { ip: '10.40.0.10' });
    const lahan = await buatLahan(k, { luas_m2: '1000' });
    const id = s.db.sisip('musim_tanam', { lahan_id: lahan, komoditas: 'sorgum', komoditas_label: 'Sorgum', luas_tanam_m2: 500, status: 'berjalan', bagikan_riset: 0 });
    const form = await k.get(`/aplikasi/musim/${id}/ubah`);
    assert.equal(form.status, 200);
    assert.match(form.teks, /<option value="sorgum" selected>Sorgum \(tersimpan\)<\/option>/);
    const r = await k.kirim(`/aplikasi/musim/${id}/ubah`, null, { komoditas: 'sorgum', luas_tanam_m2: '600', luas_tanam_m2_satuan: 'm2', status: 'selesai' });
    assert.equal(r.status, 303, teksPolos(r.teks).slice(0, 300));
    const m = s.db.get('SELECT komoditas, komoditas_label, luas_tanam_m2, status FROM musim_tanam WHERE id = ?', id);
    assert.deepEqual({ ...m }, { komoditas: 'sorgum', komoditas_label: 'Sorgum', luas_tanam_m2: 600, status: 'selesai' });
    const detail = await k.get(`/aplikasi/musim/${id}`);
    assert.equal(detail.status, 200);
    assert.match(teksPolos(detail.teks), /Rencana kebutuhan otomatis tersedia untuk komoditas/);
  });

  test('hapus akun: butuh sandi + konfirmasi; menghapus semua data turunan', async () => {
    const k = await penggunaBaru(s.base, { ip: '10.40.0.9', email: 'pamit@contoh.id', sandi: 'sandi-pamit-123' });
    const uid = s.db.nilai('SELECT id FROM pengguna WHERE email = ?', 'pamit@contoh.id');
    const lahan = await buatLahan(k);
    await k.kirim(`/aplikasi/lahan/${lahan}/uji-tanah/baru`, null, { tanggal: '2026-09-01', metode: 'puts', ph_h2o: '6' });
    const musim = await buatMusim(k, lahan);
    await buatAnak(k, musim, 'kegiatan', { tanggal: '2026-07-01', jenis: 'tanam', biaya_rp: '1000' });
    await buatAnak(k, musim, 'opt', { tanggal: '2026-07-02', jenis_opt: 'gulma', nama_opt: 'Teki' });
    await buatAnak(k, musim, 'panen', { tanggal: '2026-10-01', luas_panen_m2: '100', luas_panen_m2_satuan: 'm2', hasil_kg: '50', bentuk_hasil: 'GKP' });
    const halaman = await k.get('/aplikasi/akun/hapus');
    assert.match(teksPolos(halaman.teks), /1 lahan, 1 uji tanah, 1 musim tanam, 1 kegiatan, 1 pengamatan OPT, dan 1 catatan panen/);
    const salah = await k.kirim('/aplikasi/akun/hapus', null, { sandi: 'bukan-sandi-1', yakin: '1' });
    assert.equal(salah.status, 422);
    assert.match(teksPolos(salah.teks), /Sandi salah/);
    const tanpaYakin = await k.kirim('/aplikasi/akun/hapus', null, { sandi: 'sandi-pamit-123' });
    assert.equal(tanpaYakin.status, 422);
    assert.equal(s.db.nilai('SELECT COUNT(*) FROM pengguna WHERE id = ?', uid), 1);
    const ok = await k.kirim('/aplikasi/akun/hapus', null, { sandi: 'sandi-pamit-123', yakin: '1' });
    assert.equal(ok.status, 303);
    const sisa = s.db.get(`SELECT
        (SELECT COUNT(*) FROM pengguna WHERE id = ?) AS pengguna,
        (SELECT COUNT(*) FROM sesi WHERE pengguna_id = ?) AS sesi,
        (SELECT COUNT(*) FROM lahan WHERE id = ?) AS lahan,
        (SELECT COUNT(*) FROM uji_tanah WHERE lahan_id = ?) AS uji,
        (SELECT COUNT(*) FROM musim_tanam WHERE id = ?) AS musim,
        (SELECT COUNT(*) FROM kegiatan WHERE musim_id = ?) AS kegiatan,
        (SELECT COUNT(*) FROM pengamatan_opt WHERE musim_id = ?) AS opt,
        (SELECT COUNT(*) FROM panen WHERE musim_id = ?) AS panen,
        (SELECT COUNT(*) FROM log_audit WHERE pengguna_id = ?) AS log`, uid, uid, lahan, lahan, musim, musim, musim, musim, uid);
    assert.deepEqual({ ...sisa }, { pengguna: 0, sesi: 0, lahan: 0, uji: 0, musim: 0, kegiatan: 0, opt: 0, panen: 0, log: 0 });
    assert.equal(s.db.nilai("SELECT COUNT(*) FROM log_audit WHERE aksi = 'hapus-akun' AND objek_id = ? AND pengguna_id IS NULL AND ip IS NULL", uid), 1);
    assert.equal((await k.get('/aplikasi/lahan')).status, 302, 'sesi sudah tidak berlaku');
  });
});
