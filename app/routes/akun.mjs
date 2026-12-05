// Akun: profil, ganti sandi, hapus akun beserta semua data.
import { html } from '../lib/html.mjs';
import { validasi, tambahGalat } from '../lib/validasi.mjs';
import { hashSandi, cocokSandi } from '../lib/auth.mjs';
import { hapusSemuaSesi, COOKIE_SESI } from '../lib/sesi.mjs';
import { periksaBatas, catatKejadian, teksTunggu } from '../lib/batas-laju.mjs';
import { catatAudit } from '../lib/db.mjs';
import { PROFESI, label } from '../lib/opsi.mjs';
import { PROVINSI, NAMA_PROVINSI } from '../lib/wilayah.mjs';
import { bidang, formulir, ringkasGalat, kv, ikon, keteranganWajib } from '../lib/tampilan.mjs';
import { waktuWib } from '../lib/html.mjs';

const SKEMA_PROFIL = {
  nama: { tipe: 'teks', label: 'Nama lengkap', wajib: true, maks: 100 },
  email: { tipe: 'email', label: 'Email', wajib: true },
  profesi: { tipe: 'enum', label: 'Profesi', wajib: true, pilihan: PROFESI },
  instansi: { tipe: 'teks', label: 'Instansi / kelompok tani', maks: 120 },
  provinsi: { tipe: 'enum', label: 'Provinsi', pilihan: NAMA_PROVINSI },
  kabupaten: { tipe: 'teks', label: 'Kabupaten/kota', maks: 80 },
  telepon: { tipe: 'teks', label: 'Telepon', maks: 20, pola: /^[0-9+()\-\s.]{6,20}$/, pesanPola: 'Nomor telepon hanya boleh berisi angka, spasi, +, -, dan tanda kurung (6–20 karakter).' },
  sandi_sekarang: { tipe: 'sandi', label: 'Sandi saat ini', wajib: false, periksaPanjang: false }
};

const SKEMA_SANDI = {
  sandi_lama: { tipe: 'sandi', label: 'Sandi lama', periksaPanjang: false },
  sandi_baru: { tipe: 'sandi', label: 'Sandi baru' },
  sandi_ulang: { tipe: 'sandi', label: 'Ulangi sandi baru', periksaPanjang: false }
};

const opsiProvinsi = () => PROVINSI.map((p) => ({ nilai: p.nama, label: p.nama }));

function halamanAkun(c, { status = 200, profil, galatProfil = {}, galatSandi = {}, pesanSandi = '' } = {}) {
  const p = c.db.get('SELECT * FROM pengguna WHERE id = ?', c.pengguna.id);
  const m = profil || p;
  const formProfil = formulir(c, {
    aksi: '/aplikasi/akun',
    tombol: 'Simpan profil',
    isi: html`${ringkasGalat(galatProfil)}${keteranganWajib()}
<div class="form-grid">
${bidang({ nama: 'nama', label: 'Nama lengkap', nilai: m.nama, galat: galatProfil.nama, wajib: true, maks: 100, attrs: { autocomplete: 'name' } })}
${bidang({ nama: 'email', tipe: 'email', label: 'Email', nilai: m.email, galat: galatProfil.email, wajib: true, maks: 254, hint: 'Mengganti email memerlukan sandi saat ini.', attrs: { autocomplete: 'email' } })}
${bidang({ nama: 'profesi', tipe: 'select', label: 'Profesi', pilihan: PROFESI, nilai: m.profesi, galat: galatProfil.profesi, wajib: true })}
${bidang({ nama: 'instansi', label: 'Instansi / kelompok tani', nilai: m.instansi, galat: galatProfil.instansi, maks: 120, hint: 'Opsional, mis. Poktan Sri Rejeki atau BPP Kec. …' })}
${bidang({ nama: 'provinsi', tipe: 'select', label: 'Provinsi', pilihan: opsiProvinsi(), kosong: '— Pilih —', nilai: m.provinsi, galat: galatProfil.provinsi })}
${bidang({ nama: 'kabupaten', label: 'Kabupaten/kota', nilai: m.kabupaten, galat: galatProfil.kabupaten, maks: 80 })}
${bidang({ nama: 'telepon', tipe: 'tel', label: 'Telepon', nilai: m.telepon, galat: galatProfil.telepon, maks: 20, attrs: { autocomplete: 'tel' } })}
${bidang({ nama: 'sandi_sekarang', tipe: 'password', label: 'Sandi saat ini', galat: galatProfil.sandi_sekarang, hint: 'Hanya perlu diisi bila mengganti email.', attrs: { autocomplete: 'current-password', maxlength: 200 } })}
</div>`
  });
  const formSandi = formulir(c, {
    aksi: '/aplikasi/akun/sandi',
    tombol: 'Ganti sandi',
    isi: html`${pesanSandi ? html`<div class="flash flash-error" role="alert">${pesanSandi}</div>` : ringkasGalat(galatSandi)}
<div class="form-grid">
${bidang({ nama: 'sandi_lama', tipe: 'password', label: 'Sandi lama', galat: galatSandi.sandi_lama, wajib: true, attrs: { autocomplete: 'current-password', maxlength: 200 } })}
${bidang({ nama: 'sandi_baru', tipe: 'password', label: 'Sandi baru', galat: galatSandi.sandi_baru, wajib: true, hint: 'Minimal 8 karakter.', attrs: { autocomplete: 'new-password', minlength: 8, maxlength: 200 } })}
${bidang({ nama: 'sandi_ulang', tipe: 'password', label: 'Ulangi sandi baru', galat: galatSandi.sandi_ulang, wajib: true, attrs: { autocomplete: 'new-password', maxlength: 200 } })}
</div>`
  });
  c.halaman({
    status,
    judul: 'Akun saya',
    aktif: 'akun',
    remahRoti: [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Akun' }],
    isi: html`${kv([['Peran', p.peran === 'admin' ? 'Admin' : 'Pengguna'], ['Profesi', label(PROFESI, p.profesi)], ['Terdaftar', waktuWib(p.dibuat)], ['Terakhir masuk', waktuWib(p.terakhir_masuk)]])}
<section aria-labelledby="h-profil"><h2 id="h-profil">Profil</h2>${formProfil}</section>
<section aria-labelledby="ganti-sandi"><h2 id="ganti-sandi">Ganti sandi</h2>
${c.pengguna.wajibGantiSandi ? html`<div class="flash flash-warn" role="status">Anda masuk dengan sandi sementara dari admin. Silakan ganti dengan sandi Anda sendiri.</div>` : ''}
${formSandi}</section>
<section aria-labelledby="h-data"><h2 id="h-data">Data saya</h2>
<div class="btn-row"><a class="btn btn-secondary" href="/aplikasi/ekspor">${ikon('unduh')}Ekspor semua data</a><a class="btn btn-danger" href="/aplikasi/akun/hapus">Hapus akun…</a></div>
<p class="small muted">Menghapus akun akan menghapus seluruh lahan, uji tanah, musim tanam, kegiatan, pengamatan OPT, dan panen Anda — serta data petani yang Anda catat — secara permanen.</p></section>`
  });
}

function batasSandi(c) {
  const kunci = `sandi:${c.pengguna.id}`;
  const b = periksaBatas(c.db, kunci, c.konfig.batas.sandiPengguna);
  return { kunci, ...b };
}

async function akun(c) {
  if (c.metode !== 'POST') return halamanAkun(c);
  const h = validasi(SKEMA_PROFIL, c.body);
  const p = c.db.get('SELECT id, email, hash_sandi FROM pengguna WHERE id = ?', c.pengguna.id);
  const gantiEmail = h.nilai.email && h.nilai.email !== String(p.email).toLowerCase();
  if (gantiEmail && h.sah) {
    const lain = c.db.get('SELECT id FROM pengguna WHERE email = ? AND id <> ?', h.nilai.email, p.id);
    if (lain) tambahGalat(h, 'email', 'Email ini sudah dipakai akun lain.');
    else if (!h.nilai.sandi_sekarang) tambahGalat(h, 'sandi_sekarang', 'Isi sandi saat ini untuk mengganti email.');
    else {
      const b = batasSandi(c);
      if (!b.boleh) tambahGalat(h, 'sandi_sekarang', `Terlalu banyak percobaan. Coba lagi dalam ${teksTunggu(b.tungguDetik)}.`);
      else {
        catatKejadian(c.db, b.kunci);
        if (!(await cocokSandi(h.nilai.sandi_sekarang, p.hash_sandi))) tambahGalat(h, 'sandi_sekarang', 'Sandi saat ini salah.');
      }
    }
  }
  if (!h.sah) return halamanAkun(c, { status: 422, profil: h.mentah, galatProfil: h.galat });
  const n = h.nilai;
  c.db.perbarui('pengguna', p.id, { nama: n.nama, email: n.email, profesi: n.profesi, instansi: n.instansi, provinsi: n.provinsi, kabupaten: n.kabupaten, telepon: n.telepon });
  catatAudit(c.db, { penggunaId: p.id, aksi: gantiEmail ? 'ubah-email' : 'ubah-profil', objek: 'pengguna', objekId: p.id, ip: c.ip });
  return c.alihkan('/aplikasi/akun', { t: 'ok', m: 'Profil disimpan.' });
}

async function gantiSandi(c) {
  const b = batasSandi(c);
  if (!b.boleh) {
    c.headerTambahan['Retry-After'] = String(b.tungguDetik);
    return halamanAkun(c, { status: 429, pesanSandi: `Terlalu banyak percobaan ganti sandi. Coba lagi dalam ${teksTunggu(b.tungguDetik)}.` });
  }
  catatKejadian(c.db, b.kunci);
  const h = validasi(SKEMA_SANDI, c.body);
  if (h.nilai.sandi_baru && h.nilai.sandi_baru !== (c.body.get('sandi_ulang') || '')) tambahGalat(h, 'sandi_ulang', 'Ulangan sandi baru tidak sama.');
  if (h.nilai.sandi_baru && h.nilai.sandi_lama && h.nilai.sandi_baru === h.nilai.sandi_lama) tambahGalat(h, 'sandi_baru', 'Sandi baru harus berbeda dari sandi lama.');
  const p = c.db.get('SELECT id, email, hash_sandi FROM pengguna WHERE id = ?', c.pengguna.id);
  if (h.sah && !(await cocokSandi(h.nilai.sandi_lama, p.hash_sandi))) tambahGalat(h, 'sandi_lama', 'Sandi lama salah.');
  if (h.sah && h.nilai.sandi_baru.toLowerCase() === String(p.email).toLowerCase()) tambahGalat(h, 'sandi_baru', 'Sandi tidak boleh sama dengan email.');
  if (!h.sah) return halamanAkun(c, { status: 422, galatSandi: h.galat });
  const hash = await hashSandi(h.nilai.sandi_baru);
  c.db.tx(() => {
    c.db.perbarui('pengguna', p.id, { hash_sandi: hash, wajib_ganti_sandi: 0 });
    hapusSemuaSesi(c.db, p.id, c.sesi.idHash);
  });
  catatAudit(c.db, { penggunaId: p.id, aksi: 'ganti-sandi', objek: 'pengguna', objekId: p.id, ip: c.ip });
  return c.alihkan('/aplikasi/akun', { t: 'ok', m: 'Sandi berhasil diganti. Sesi di perangkat lain telah dikeluarkan.' });
}

function hitungData(db, uid) {
  return db.get(`SELECT
      (SELECT COUNT(*) FROM lahan WHERE pengguna_id = ?) AS lahan,
      (SELECT COUNT(*) FROM uji_tanah u JOIN lahan l ON l.id = u.lahan_id WHERE l.pengguna_id = ?) AS uji,
      (SELECT COUNT(*) FROM musim_tanam m JOIN lahan l ON l.id = m.lahan_id WHERE l.pengguna_id = ?) AS musim,
      (SELECT COUNT(*) FROM kegiatan k JOIN musim_tanam m ON m.id = k.musim_id JOIN lahan l ON l.id = m.lahan_id WHERE l.pengguna_id = ?) AS kegiatan,
      (SELECT COUNT(*) FROM pengamatan_opt o JOIN musim_tanam m ON m.id = o.musim_id JOIN lahan l ON l.id = m.lahan_id WHERE l.pengguna_id = ?) AS opt,
      (SELECT COUNT(*) FROM panen p JOIN musim_tanam m ON m.id = p.musim_id JOIN lahan l ON l.id = m.lahan_id WHERE l.pengguna_id = ?) AS panen,
      (SELECT COUNT(*) FROM petani WHERE pengguna_id = ?) AS petani,
      (SELECT COUNT(*) FROM petani_lahan pl JOIN petani pt ON pt.id = pl.petani_id WHERE pt.pengguna_id = ?) AS lahan_petani`,
  uid, uid, uid, uid, uid, uid, uid, uid);
}

/** Admin aktif terakhir tidak boleh menghapus akunnya (aplikasi akan tanpa admin). */
function adminTerakhir(c) {
  return Boolean(c.pengguna.admin) && Number(c.db.nilai("SELECT COUNT(*) FROM pengguna WHERE peran = 'admin' AND aktif = 1")) <= 1;
}

function halamanHapus(c, status = 200, galat = {}, pesan = '') {
  const n = hitungData(c.db, c.pengguna.id);
  const form = adminTerakhir(c) ? html`<div class="flash flash-warn" role="alert">Anda adalah admin aktif terakhir. Jadikan pengguna lain admin terlebih dahulu (menu <a href="/aplikasi/admin/pengguna">Admin → Pengguna</a>) sebelum menghapus akun ini.</div>` : formulir(c, {
    aksi: '/aplikasi/akun/hapus',
    tombol: 'Hapus akun dan semua data',
    tombolKelas: 'btn btn-danger',
    batal: '/aplikasi/akun',
    attrs: { 'data-konfirmasi': 'Hapus akun dan SEMUA data secara permanen? Tindakan ini tidak dapat dibatalkan.' },
    isi: html`${pesan ? html`<div class="flash flash-error" role="alert">${pesan}</div>` : ringkasGalat(galat)}
<div class="form-grid">
${bidang({ nama: 'sandi', tipe: 'password', label: 'Sandi Anda', galat: galat.sandi, wajib: true, attrs: { autocomplete: 'current-password', maxlength: 200 } })}
${bidang({ nama: 'yakin', tipe: 'centang', label: 'Saya mengerti bahwa semua data akan dihapus permanen dan tidak dapat dipulihkan.', galat: galat.yakin, wajib: true })}
</div>`
  });
  c.halaman({
    status,
    judul: 'Hapus akun',
    aktif: 'akun',
    remahRoti: [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Akun', url: '/aplikasi/akun' }, { nama: 'Hapus akun' }],
    isi: html`<div class="callout danger"><p class="callout-title">${ikon('peringatan')}Tindakan permanen</p>
<p>Data berikut akan dihapus: <strong>${n.lahan}</strong> lahan, <strong>${n.uji}</strong> uji tanah, <strong>${n.musim}</strong> musim tanam, <strong>${n.kegiatan}</strong> kegiatan, <strong>${n.opt}</strong> pengamatan OPT, dan <strong>${n.panen}</strong> catatan panen.</p>
${n.petani ? html`<p>Ikut terhapus juga <strong>${n.petani}</strong> data petani yang Anda catat beserta <strong>${n.lahan_petani}</strong> bidang lahannya.</p>` : ''}
<p>Sebaiknya <a href="/aplikasi/ekspor">ekspor data</a> terlebih dahulu.</p></div>
${form}`
  });
}

async function hapusAkun(c) {
  if (c.metode !== 'POST') return halamanHapus(c);
  if (adminTerakhir(c)) return halamanHapus(c, 409);
  const b = batasSandi(c);
  if (!b.boleh) {
    c.headerTambahan['Retry-After'] = String(b.tungguDetik);
    return halamanHapus(c, 429, {}, `Terlalu banyak percobaan. Coba lagi dalam ${teksTunggu(b.tungguDetik)}.`);
  }
  catatKejadian(c.db, b.kunci);
  const h = validasi({
    sandi: { tipe: 'sandi', label: 'Sandi', periksaPanjang: false },
    yakin: { tipe: 'centang', label: 'Konfirmasi', wajib: true, pesanWajib: 'Centang konfirmasi bila Anda yakin.' }
  }, c.body);
  const uid = c.pengguna.id;
  const p = c.db.get('SELECT id, hash_sandi FROM pengguna WHERE id = ?', uid);
  if (h.nilai.sandi && !(await cocokSandi(h.nilai.sandi, p.hash_sandi))) tambahGalat(h, 'sandi', 'Sandi salah.');
  if (!h.sah) return halamanHapus(c, 422, h.galat);
  c.db.tx(() => {
    // Jejak audit milik pengguna ikut dihapus (privasi); sisakan satu catatan anonim.
    c.db.run('DELETE FROM log_audit WHERE pengguna_id = ?', uid);
    c.db.run('DELETE FROM batas_laju WHERE kunci = ?', `sandi:${uid}`);
    c.db.run('DELETE FROM pengguna WHERE id = ?', uid); // ON DELETE CASCADE: sesi, lahan → … → panen
    catatAudit(c.db, { penggunaId: null, aksi: 'hapus-akun', objek: 'pengguna', objekId: uid, ip: null });
  });
  c.hapusCookie(COOKIE_SESI, '/');
  c.sesi = null;
  c.pengguna = null;
  return c.alihkan('/aplikasi/', { t: 'ok', m: 'Akun dan semua data Anda telah dihapus. Terima kasih telah memakai Serum78.' });
}

export function daftarkan(r) {
  r.form('/aplikasi/akun', akun);
  r.post('/aplikasi/akun/sandi', gantiSandi);
  r.form('/aplikasi/akun/hapus', hapusAkun);
}
