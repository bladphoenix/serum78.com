// Panel admin: statistik, daftar pengguna (cari + halaman), aktif/nonaktif, ubah peran,
// reset sandi (sandi sementara ditampilkan sekali), ekspor semua tabel.
import { html, raw, angka, luas, waktuWib, tglPendek } from '../lib/html.mjs';
import { validasi } from '../lib/validasi.mjs';
import { hashSandi, sandiAcak } from '../lib/auth.mjs';
import { hapusSemuaSesi } from '../lib/sesi.mjs';
import { catatAudit, KOLOM } from '../lib/db.mjs';
import { GalatHttp } from '../lib/http.mjs';
import { keCsv } from '../lib/csv.mjs';
import { PROFESI, PERAN, STATUS_MUSIM, label } from '../lib/opsi.mjs';
import { tabel, kotakStat, paginasi, lencana, faktaGrid, inputCsrf, ikon } from '../lib/tampilan.mjs';
import { muatPetani, ringkasan as ringkasanPetani, lencanaKlaster } from '../lib/petani.mjs';

/** Kartu ringkasan pendataan petani (semua pencatat). */
function kartuPetani(c) {
  const rows = muatPetani(c.db, c.data, {});
  const r = ringkasanPetani(rows);
  const pencatat = new Set(rows.map((p) => p.pengguna_id)).size;
  return html`<section class="box kotak-petani" aria-labelledby="h-admin-petani"><h2 id="h-admin-petani" class="h-kecil">Pendataan petani</h2>
<div class="stat-grid">
${kotakStat({ nilai: angka(r.petani, 0), satuan: 'petani', label: `dari ${angka(pencatat, 0)} pencatat` })}
${kotakStat({ nilai: angka(r.lahan, 0), satuan: 'bidang', label: `${angka(r.luasM2 / 10000, 2)} ha`, warna: 'soil' })}
</div>
<ul class="klaster-ringkas">${['A', 'B', 'C'].map((k) => html`<li>${lencanaKlaster(k)}<strong>${angka(r.klaster[k], 0)}</strong></li>`)}<li><span class="klaster k-na"><span class="klaster-sampel" aria-hidden="true"></span>Tanpa klaster</span><strong>${angka(r.klaster.tanpa, 0)}</strong></li></ul>
<div class="btn-row"><a class="btn btn-sm" href="/aplikasi/petani">${ikon('petani')}Semua data petani</a><a class="btn btn-sm btn-secondary" href="/aplikasi/petani/peta">${ikon('peta')}Peta</a><a class="btn btn-sm btn-secondary" href="/aplikasi/petani/ekspor.csv" download>${ikon('unduh')}CSV</a></div>
</section>`;
}

const remahAdmin = (...lain) => [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Admin', url: '/aplikasi/admin' }, ...lain];

function statistik(c) {
  const db = c.db;
  const n = db.get(`SELECT
      (SELECT COUNT(*) FROM pengguna) AS pengguna,
      (SELECT COUNT(*) FROM pengguna WHERE aktif = 1) AS aktif,
      (SELECT COUNT(*) FROM pengguna WHERE peran = 'admin') AS admin,
      (SELECT COUNT(*) FROM pengguna WHERE dibuat >= ?) AS baru30,
      (SELECT COUNT(*) FROM pengguna WHERE terakhir_masuk >= ?) AS masuk30,
      (SELECT COUNT(*) FROM lahan) AS lahan,
      (SELECT COALESCE(SUM(luas_m2), 0) FROM lahan) AS luas,
      (SELECT COUNT(*) FROM uji_tanah) AS uji,
      (SELECT COUNT(*) FROM musim_tanam) AS musim,
      (SELECT COUNT(*) FROM musim_tanam WHERE bagikan_riset = 1) AS riset,
      (SELECT COUNT(*) FROM kegiatan) AS kegiatan,
      (SELECT COUNT(*) FROM pengamatan_opt) AS opt,
      (SELECT COUNT(*) FROM panen) AS panen,
      (SELECT COUNT(*) FROM sesi WHERE kedaluwarsa > ?) AS sesi`,
  new Date(Date.now() - 30 * 86400000).toISOString(), new Date(Date.now() - 30 * 86400000).toISOString(), new Date().toISOString());
  const perStatus = db.all('SELECT status, COUNT(*) AS n FROM musim_tanam GROUP BY status');
  const perKomoditas = db.all('SELECT komoditas_label AS k, COUNT(*) AS n FROM musim_tanam GROUP BY komoditas, komoditas_label ORDER BY n DESC LIMIT 10');
  const perProfesi = db.all('SELECT profesi, COUNT(*) AS n FROM pengguna GROUP BY profesi ORDER BY n DESC');
  const log = db.all(`SELECT a.waktu, a.aksi, a.objek, a.objek_id, a.ip, p.email FROM log_audit a LEFT JOIN pengguna p ON p.id = a.pengguna_id ORDER BY a.id DESC LIMIT 25`);
  c.halaman({
    judul: 'Panel admin', aktif: 'admin', remahRoti: [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Admin' }],
    aksi: html`<a class="btn btn-sm" href="/aplikasi/admin/pengguna">${ikon('pengguna')}Pengguna</a><a class="btn btn-sm btn-secondary" href="/aplikasi/admin/ekspor">${ikon('unduh')}Ekspor</a>`,
    isi: html`<div class="stat-grid">
${kotakStat({ nilai: angka(n.pengguna, 0), satuan: 'pengguna', label: `${n.aktif} aktif · ${n.admin} admin` })}
${kotakStat({ nilai: angka(n.baru30, 0), satuan: 'baru', label: `daftar 30 hari terakhir · ${n.masuk30} masuk`, warna: 'gold' })}
${kotakStat({ nilai: angka(n.lahan, 0), satuan: 'lahan', label: luas(n.luas), warna: 'soil' })}
${kotakStat({ nilai: angka(n.musim, 0), satuan: 'musim', label: `${n.riset} dibagikan untuk riset`, warna: 'info' })}
${kotakStat({ nilai: angka(n.panen, 0), satuan: 'panen', label: `${n.kegiatan} kegiatan · ${n.opt} OPT · ${n.uji} uji tanah` })}
${kotakStat({ nilai: angka(n.sesi, 0), satuan: 'sesi', label: 'sesi masuk aktif' })}
</div>
${kartuPetani(c)}
<div class="cols-2">
<div>${tabel({ kolom: [{ label: 'Status musim' }, { label: 'Jumlah', num: true }], baris: perStatus.map((s) => [label(STATUS_MUSIM, s.status), angka(s.n, 0)]), kepalaBaris: true, caption: 'Musim per status' })}
${tabel({ kolom: [{ label: 'Profesi' }, { label: 'Pengguna', num: true }], baris: perProfesi.map((s) => [label(PROFESI, s.profesi), angka(s.n, 0)]), kepalaBaris: true, caption: 'Pengguna per profesi' })}</div>
<div>${tabel({ kolom: [{ label: 'Komoditas' }, { label: 'Musim', num: true }], baris: perKomoditas.map((s) => [s.k, angka(s.n, 0)]), kepalaBaris: true, caption: 'Komoditas terbanyak' })}</div>
</div>
<h2>Log audit terbaru</h2>
${tabel({ responsif: true, kolom: [{ label: 'Waktu' }, { label: 'Pengguna' }, { label: 'Aksi' }, { label: 'Objek' }, { label: 'IP' }], baris: log.map((a) => [waktuWib(a.waktu), a.email || '–', a.aksi, a.objek ? `${a.objek}${a.objek_id ? ' #' + a.objek_id : ''}` : '–', a.ip || '–']) })}`
  });
}

function escLike(s) {
  return s.replace(/[\\%_]/g, (x) => '\\' + x);
}

function daftarPengguna(c) {
  const q = String(c.query.get('q') || '').trim().slice(0, 100);
  const hal = Math.max(1, Math.min(100000, Number.parseInt(c.query.get('hal') || '1', 10) || 1));
  const per = 25;
  const where = q ? "WHERE (p.email LIKE ? ESCAPE '\\' OR p.nama LIKE ? ESCAPE '\\')" : '';
  const param = q ? [`%${escLike(q)}%`, `%${escLike(q)}%`] : [];
  const total = Number(c.db.nilai(`SELECT COUNT(*) FROM pengguna p ${where}`, ...param));
  const rows = c.db.all(`SELECT p.id, p.email, p.nama, p.peran, p.profesi, p.provinsi, p.aktif, p.dibuat, p.terakhir_masuk,
      (SELECT COUNT(*) FROM lahan l WHERE l.pengguna_id = p.id) AS n_lahan
    FROM pengguna p ${where} ORDER BY p.id DESC LIMIT ? OFFSET ?`, ...param, per, (hal - 1) * per);
  const url = (h) => `/aplikasi/admin/pengguna?${new URLSearchParams({ ...(q ? { q } : {}), hal: String(h) })}`;
  c.halaman({
    judul: 'Pengguna', aktif: 'admin', remahRoti: remahAdmin({ nama: 'Pengguna' }),
    isi: html`<form method="get" action="/aplikasi/admin/pengguna" class="filter-bar" role="search">
<div class="field"><label for="f-q">Cari nama atau email</label><input id="f-q" type="search" name="q" value="${q}" maxlength="100"></div>
<div class="field field-tombol"><button class="btn btn-secondary" type="submit">Cari</button></div></form>
<p class="small muted">${total} pengguna${q ? ` cocok dengan “${q}”` : ''}.</p>
${tabel({
    responsif: true,
    kolom: [{ label: 'Nama' }, { label: 'Email' }, { label: 'Profesi' }, { label: 'Provinsi' }, { label: 'Lahan', num: true }, { label: 'Status' }, { label: 'Terdaftar' }, { label: 'Terakhir masuk' }],
    baris: rows.map((p) => [html`<a href="/aplikasi/admin/pengguna/${p.id}">${p.nama}</a>${p.peran === 'admin' ? html` ${lencana('admin', 'badge-blue')}` : ''}`, p.email, label(PROFESI, p.profesi), p.provinsi || '–', angka(p.n_lahan, 0),
      p.aktif ? lencana('aktif', 'badge-green') : lencana('nonaktif', 'badge-red'), tglPendek(p.dibuat), p.terakhir_masuk ? waktuWib(p.terakhir_masuk) : '–'])
  })}
${paginasi(hal, Math.max(1, Math.ceil(total / per)), url)}`
  });
}

function ambilPengguna(c) {
  const p = c.db.get('SELECT id, email, nama, peran, profesi, instansi, provinsi, kabupaten, telepon, aktif, wajib_ganti_sandi, dibuat, diperbarui, terakhir_masuk FROM pengguna WHERE id = ?', c.params.id);
  if (!p) throw new GalatHttp(404, 'Pengguna tidak ditemukan.');
  return p;
}

function halamanDetail(c, p, { status = 200, sandiSementara = null } = {}) {
  const n = c.db.get(`SELECT (SELECT COUNT(*) FROM lahan WHERE pengguna_id = ?) AS lahan, (SELECT COALESCE(SUM(luas_m2), 0) FROM lahan WHERE pengguna_id = ?) AS luas,
      (SELECT COUNT(*) FROM musim_tanam m JOIN lahan l ON l.id = m.lahan_id WHERE l.pengguna_id = ?) AS musim,
      (SELECT COUNT(*) FROM petani WHERE pengguna_id = ?) AS petani,
      (SELECT COUNT(*) FROM sesi WHERE pengguna_id = ? AND kedaluwarsa > ?) AS sesi`, p.id, p.id, p.id, p.id, p.id, new Date().toISOString());
  const lahan = c.db.all('SELECT id, nama, luas_m2, kabupaten, provinsi FROM lahan WHERE pengguna_id = ? ORDER BY id LIMIT 50', p.id);
  const diriSendiri = p.id === c.pengguna.id;
  const formAktif = diriSendiri ? html`<p class="small muted">Anda tidak dapat menonaktifkan akun sendiri.</p>` : html`<form method="post" action="/aplikasi/admin/pengguna/${p.id}/aktif">${inputCsrf(c)}<input type="hidden" name="aktif" value="${p.aktif ? '0' : '1'}"><button type="submit" class="btn ${p.aktif ? 'btn-danger' : ''}">${p.aktif ? 'Nonaktifkan akun' : 'Aktifkan akun'}</button></form>`;
  const formPeran = html`<form method="post" action="/aplikasi/admin/pengguna/${p.id}/peran" class="form-inline">${inputCsrf(c)}<label for="f-peran">Peran</label><select id="f-peran" name="peran">${PERAN.map((x) => html`<option value="${x.nilai}"${x.nilai === p.peran ? raw(' selected') : ''}>${x.label}</option>`)}</select><button type="submit" class="btn btn-secondary">Simpan peran</button></form>`;
  const formReset = html`<form method="post" action="/aplikasi/admin/pengguna/${p.id}/reset-sandi" data-konfirmasi="Atur ulang sandi pengguna ini? Sandi lama tidak berlaku lagi dan semua sesinya dikeluarkan.">${inputCsrf(c)}<button type="submit" class="btn btn-secondary">Atur ulang sandi</button></form>`;
  c.halaman({
    status,
    judul: p.nama, aktif: 'admin', remahRoti: remahAdmin({ nama: 'Pengguna', url: '/aplikasi/admin/pengguna' }, { nama: p.nama }),
    isi: html`${sandiSementara ? html`<div class="flash flash-warn sandi-sementara" role="alert"><p><strong>Sandi sementara untuk ${p.email}:</strong></p><p class="kode-sandi"><code>${sandiSementara}</code></p><p class="small">Sandi ini hanya ditampilkan sekali. Sampaikan kepada pengguna lewat saluran yang aman; pengguna akan diminta menggantinya.</p></div>` : ''}
${faktaGrid([
    ['Email', p.email], ['Peran', label(PERAN, p.peran)], ['Status', p.aktif ? 'Aktif' : 'Nonaktif'], ['Profesi', label(PROFESI, p.profesi)],
    ['Instansi', p.instansi], ['Wilayah', [p.kabupaten, p.provinsi].filter(Boolean).join(', ') || null], ['Telepon', p.telepon],
    ['Terdaftar', waktuWib(p.dibuat)], ['Terakhir masuk', p.terakhir_masuk ? waktuWib(p.terakhir_masuk) : 'Belum pernah'],
    ['Data', `${n.lahan} lahan (${luas(n.luas)}) · ${n.musim} musim · ${n.petani} petani didata`], ['Sesi aktif', String(n.sesi)], ['Wajib ganti sandi', p.wajib_ganti_sandi ? 'Ya' : 'Tidak']
  ])}
<h2>Tindakan</h2>
<div class="admin-aksi">${formAktif}${formPeran}${formReset}</div>
<h2>Lahan</h2>
${lahan.length ? tabel({ kolom: [{ label: 'Nama' }, { label: 'Luas', num: true }, { label: 'Wilayah' }], baris: lahan.map((l) => [l.nama, luas(l.luas_m2), [l.kabupaten, l.provinsi].filter(Boolean).join(', ') || '–']) }) : html`<p class="muted">Belum ada lahan.</p>`}`
  });
}

function detailPengguna(c) {
  return halamanDetail(c, ambilPengguna(c));
}

function aturAktif(c) {
  const p = ambilPengguna(c);
  const h = validasi({ aktif: { tipe: 'enum', label: 'Status', wajib: true, pilihan: ['0', '1'] } }, c.body);
  if (!h.sah) throw new GalatHttp(400, 'Nilai status tidak valid.');
  if (p.id === c.pengguna.id) return c.alihkan(`/aplikasi/admin/pengguna/${p.id}`, { t: 'error', m: 'Anda tidak dapat menonaktifkan akun sendiri.' });
  const aktif = h.nilai.aktif === '1' ? 1 : 0;
  if (!aktif && p.peran === 'admin' && Number(c.db.nilai("SELECT COUNT(*) FROM pengguna WHERE peran = 'admin' AND aktif = 1")) <= 1) {
    return c.alihkan(`/aplikasi/admin/pengguna/${p.id}`, { t: 'error', m: 'Admin aktif terakhir tidak dapat dinonaktifkan.' });
  }
  c.db.tx(() => {
    c.db.perbarui('pengguna', p.id, { aktif });
    if (!aktif) hapusSemuaSesi(c.db, p.id);
  });
  catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: aktif ? 'admin-aktifkan' : 'admin-nonaktifkan', objek: 'pengguna', objekId: p.id, ip: c.ip });
  return c.alihkan(`/aplikasi/admin/pengguna/${p.id}`, { t: 'ok', m: aktif ? 'Akun diaktifkan.' : 'Akun dinonaktifkan dan semua sesinya dikeluarkan.' });
}

function aturPeran(c) {
  const p = ambilPengguna(c);
  const h = validasi({ peran: { tipe: 'enum', label: 'Peran', wajib: true, pilihan: PERAN } }, c.body);
  if (!h.sah) throw new GalatHttp(400, 'Peran tidak valid.');
  if (p.peran === 'admin' && h.nilai.peran !== 'admin' && Number(c.db.nilai("SELECT COUNT(*) FROM pengguna WHERE peran = 'admin' AND aktif = 1")) <= 1) {
    return c.alihkan(`/aplikasi/admin/pengguna/${p.id}`, { t: 'error', m: 'Tidak dapat menurunkan peran admin terakhir.' });
  }
  c.db.perbarui('pengguna', p.id, { peran: h.nilai.peran });
  catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: `admin-peran-${h.nilai.peran}`, objek: 'pengguna', objekId: p.id, ip: c.ip });
  if (p.id === c.pengguna.id && h.nilai.peran !== 'admin') return c.alihkan('/aplikasi/', { t: 'ok', m: 'Peran Anda diubah menjadi pengguna.' });
  return c.alihkan(`/aplikasi/admin/pengguna/${p.id}`, { t: 'ok', m: `Peran diubah menjadi ${label(PERAN, h.nilai.peran)}.` });
}

async function resetSandi(c) {
  const p = ambilPengguna(c);
  const sandi = sandiAcak(14);
  const hash = await hashSandi(sandi);
  c.db.tx(() => {
    c.db.perbarui('pengguna', p.id, { hash_sandi: hash, wajib_ganti_sandi: 1 });
    if (p.id === c.pengguna.id) hapusSemuaSesi(c.db, p.id, c.sesi.idHash);
    else hapusSemuaSesi(c.db, p.id);
  });
  catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'admin-reset-sandi', objek: 'pengguna', objekId: p.id, ip: c.ip });
  // Ditampilkan langsung (bukan lewat flash/cookie) dan tidak disimpan di mana pun.
  return halamanDetail(c, { ...p, wajib_ganti_sandi: 1 }, { sandiSementara: sandi });
}

// ------------------------------------------------------------------ ekspor semua tabel

// Kolom eksplisit: hash sandi, token sesi, dan tabel batas laju tidak pernah diekspor.
const kolomTabel = (t) => ['id', ...KOLOM[t], 'dibuat', 'diperbarui'];
const EKSPOR_ADMIN = {
  pengguna: { tabel: 'pengguna', kolom: ['id', 'email', 'nama', 'peran', 'profesi', 'instansi', 'provinsi', 'kabupaten', 'telepon', 'aktif', 'wajib_ganti_sandi', 'dibuat', 'diperbarui', 'terakhir_masuk'] },
  lahan: { tabel: 'lahan', kolom: kolomTabel('lahan') },
  'uji-tanah': { tabel: 'uji_tanah', kolom: kolomTabel('uji_tanah') },
  musim: { tabel: 'musim_tanam', kolom: kolomTabel('musim_tanam') },
  kegiatan: { tabel: 'kegiatan', kolom: kolomTabel('kegiatan') },
  opt: { tabel: 'pengamatan_opt', kolom: kolomTabel('pengamatan_opt') },
  panen: { tabel: 'panen', kolom: kolomTabel('panen') },
  petani: { tabel: 'petani', kolom: kolomTabel('petani') },
  'petani-lahan': { tabel: 'petani_lahan', kolom: kolomTabel('petani_lahan') },
  'log-audit': { tabel: 'log_audit', kolom: ['id', 'pengguna_id', 'aksi', 'objek', 'objek_id', 'waktu', 'ip'] }
};

function halamanEkspor(c) {
  c.halaman({
    judul: 'Ekspor semua tabel', aktif: 'admin', remahRoti: remahAdmin({ nama: 'Ekspor' }),
    isi: html`<p>Ekspor seluruh isi basis data (tanpa hash sandi dan token sesi). Tangani berkas ini sebagai data pribadi.</p>
${tabel({ kolom: [{ label: 'Tabel' }, { label: 'Unduh' }], kepalaBaris: true, baris: Object.keys(EKSPOR_ADMIN).map((t) => [t, html`<span class="actions"><a class="btn btn-sm btn-secondary" href="/aplikasi/admin/ekspor/${t}.csv" download>CSV</a><a class="btn btn-sm btn-secondary" href="/aplikasi/admin/ekspor/${t}.csv?excel=1" download>Excel</a></span>`]) })}`
  });
}

function eksporCsv(c) {
  // Object.hasOwn: nama seperti "constructor" tidak boleh mengambil properti prototipe (dulu → 500).
  const def = Object.hasOwn(EKSPOR_ADMIN, c.params.tabel) ? EKSPOR_ADMIN[c.params.tabel] : null;
  if (!def) throw new GalatHttp(404, 'Tabel tidak dikenal.');
  const baris = c.db.all(`SELECT ${def.kolom.join(', ')} FROM ${def.tabel} ORDER BY id`);
  const kolom = def.kolom;
  catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'admin-ekspor', objek: c.params.tabel, ip: c.ip });
  const excel = c.query.get('excel') === '1';
  c.unduh(`serum78-admin-${c.params.tabel}-${new Date().toISOString().slice(0, 10)}${excel ? '-excel' : ''}.csv`, 'text/csv; charset=utf-8', keCsv(kolom.map((id) => ({ id, label: id })), baris, { excel }));
}

export function daftarkan(r) {
  const a = { admin: true };
  r.get('/aplikasi/admin', statistik, a);
  r.get('/aplikasi/admin/pengguna', daftarPengguna, a);
  r.get('/aplikasi/admin/pengguna/:id', detailPengguna, a);
  r.post('/aplikasi/admin/pengguna/:id/aktif', aturAktif, a);
  r.post('/aplikasi/admin/pengguna/:id/peran', aturPeran, a);
  r.post('/aplikasi/admin/pengguna/:id/reset-sandi', resetSandi, a);
  r.get('/aplikasi/admin/ekspor', halamanEkspor, a);
  r.get(/^\/aplikasi\/admin\/ekspor\/(?<tabel>[a-z-]{1,30})\.csv$/, eksporCsv, a);
}
