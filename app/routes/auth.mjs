// Daftar, masuk, keluar.
import { html, raw } from '../lib/html.mjs';
import { validasi, tambahGalat } from '../lib/validasi.mjs';
import { hashSandi, cocokSandi } from '../lib/auth.mjs';
import { buatSesi, hapusSesiHash, COOKIE_SESI } from '../lib/sesi.mjs';
import { periksaBatas, catatKejadian, hapusKejadian, hapusKejadianId, teksTunggu } from '../lib/batas-laju.mjs';
import { catatAudit, sekarang } from '../lib/db.mjs';
import { PROFESI } from '../lib/opsi.mjs';
import { PROVINSI, NAMA_PROVINSI } from '../lib/wilayah.mjs';
import { bingkaiAuth, bidang, formulir, ringkasGalat, ikon } from '../lib/tampilan.mjs';

/** Parameter ?lanjut= hanya boleh jalur internal /aplikasi/… */
export function lanjutAman(v) {
  const s = String(v || '');
  if (!s || s.length > 500 || !s.startsWith('/aplikasi') || s.startsWith('//') || s.includes('\\') || /[\u0000-\u001f\u007f]/.test(s)) return '/aplikasi/';
  let u;
  try { u = new URL(s, 'http://lokal.invalid'); } catch { return '/aplikasi/'; }
  if (u.origin !== 'http://lokal.invalid') return '/aplikasi/';
  if (!(u.pathname === '/aplikasi' || u.pathname.startsWith('/aplikasi/'))) return '/aplikasi/';
  if (/^\/aplikasi\/(keluar|masuk|daftar)(\/|$)/.test(u.pathname)) return '/aplikasi/';
  return u.pathname + u.search;
}

/** Mulai sesi baru (id sesi selalu baru saat masuk) dan pasang cookie. */
export function mulaiSesi(c, penggunaId) {
  if (c.sesi) hapusSesiHash(c.db, c.sesi.idHash);
  const s = buatSesi(c.db, penggunaId, { ip: c.ip, ua: c.req.headers['user-agent'], hari: c.konfig.sesiHari });
  c.aturCookie(COOKIE_SESI, s.id, { maxAge: c.konfig.sesiHari * 86400, path: '/' });
  c.db.run('UPDATE pengguna SET terakhir_masuk = ? WHERE id = ?', sekarang(), penggunaId);
  return s;
}

function halamanBatas(c, judul, pesan, detik) {
  c.headerTambahan['Retry-After'] = String(detik);
  c.render(429, {
    judul,
    isi: bingkaiAuth(c, {
      judul,
      remahRoti: [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: judul }],
      isi: html`<div class="flash flash-error" role="alert">${pesan}</div><p><a href="/aplikasi/">Kembali ke halaman aplikasi</a></p>`
    })
  });
}

// ------------------------------------------------------------------ daftar

const SKEMA_DAFTAR = {
  nama: { tipe: 'teks', label: 'Nama lengkap', wajib: true, maks: 100 },
  email: { tipe: 'email', label: 'Email', wajib: true },
  sandi: { tipe: 'sandi', label: 'Sandi' },
  sandi_ulang: { tipe: 'sandi', label: 'Ulangi sandi', periksaPanjang: false },
  profesi: { tipe: 'enum', label: 'Profesi', wajib: true, pilihan: PROFESI },
  provinsi: { tipe: 'enum', label: 'Provinsi', wajib: true, pilihan: NAMA_PROVINSI },
  setuju: { tipe: 'centang', label: 'Persetujuan', wajib: true, pesanWajib: 'Centang persetujuan syarat penggunaan dan kebijakan privasi.' }
};

const opsiProvinsi = () => PROVINSI.map((p) => ({ nilai: p.nama, label: p.nama }));

function formDaftar(c, m = {}, g = {}) {
  return formulir(c, {
    aksi: '/aplikasi/daftar',
    tombol: 'Daftar',
    isi: html`${ringkasGalat(g)}
<div class="form-grid">
${bidang({ nama: 'nama', label: 'Nama lengkap', nilai: m.nama, galat: g.nama, wajib: true, maks: 100, attrs: { autocomplete: 'name' } })}
${bidang({ nama: 'email', tipe: 'email', label: 'Email', nilai: m.email, galat: g.email, wajib: true, maks: 254, attrs: { autocomplete: 'email', inputmode: 'email' } })}
${bidang({ nama: 'sandi', tipe: 'password', label: 'Sandi', galat: g.sandi, wajib: true, hint: 'Minimal 8 karakter. Gunakan gabungan kata yang mudah Anda ingat.', attrs: { autocomplete: 'new-password', minlength: 8, maxlength: 200 } })}
${bidang({ nama: 'sandi_ulang', tipe: 'password', label: 'Ulangi sandi', galat: g.sandi_ulang, wajib: true, attrs: { autocomplete: 'new-password', maxlength: 200 } })}
${bidang({ nama: 'profesi', tipe: 'select', label: 'Profesi', pilihan: PROFESI, kosong: 'Pilih profesi', nilai: m.profesi, galat: g.profesi, wajib: true })}
${bidang({ nama: 'provinsi', tipe: 'select', label: 'Provinsi', pilihan: opsiProvinsi(), kosong: 'Pilih provinsi', nilai: m.provinsi, galat: g.provinsi, wajib: true })}
<div class="visually-hidden" aria-hidden="true"><label for="f-website">Jangan diisi</label><input id="f-website" name="website" type="text" tabindex="-1" autocomplete="off" value=""></div>
${bidang({ nama: 'setuju', tipe: 'centang', label: raw('Saya menyetujui <a href="/syarat-penggunaan/">syarat penggunaan</a> dan <a href="/kebijakan-privasi/">kebijakan privasi</a> Serum78.'), nilai: m.setuju, galat: g.setuju, wajib: true })}
</div>`
  });
}

function halamanDaftar(c, status, m, g, pesan) {
  c.render(status, {
    judul: 'Daftar akun',
    deskripsi: 'Daftar gratis untuk mencatat lahan, uji tanah, musim tanam, pupuk, dan panen.',
    isi: bingkaiAuth(c, {
      judul: 'Daftar akun',
      remahRoti: [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Daftar' }],
      isi: html`${pesan ? html`<div class="flash flash-error" role="alert">${pesan}</div>` : ''}
<p class="muted">Gratis. Data Anda tidak dapat dilihat pengguna lain; ringkasan panen hanya ikut agregat riset anonim bila Anda memilih membagikannya.</p>
${formDaftar(c, m, g)}
<p class="small">Sudah punya akun? <a href="/aplikasi/masuk">Masuk di sini</a>.</p>`
    })
  });
}

function halamanDitutup(c) {
  c.render(403, {
    judul: 'Pendaftaran ditutup',
    isi: bingkaiAuth(c, {
      judul: 'Pendaftaran ditutup',
      remahRoti: [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Daftar' }],
      isi: html`<div class="flash flash-warn" role="status">Pendaftaran akun baru sedang ditutup sementara.</div><p>Bila sudah punya akun, silakan <a href="/aplikasi/masuk">masuk</a>.</p>`
    })
  });
}

async function daftar(c) {
  if (c.pengguna) return c.alihkan('/aplikasi/');
  if (!c.konfig.registrasiTerbuka) return halamanDitutup(c);
  if (c.metode !== 'POST') return halamanDaftar(c, 200, {}, {});

  const b = c.body;
  const kunciIp = `daftar:${c.ip}`;
  const batas = periksaBatas(c.db, kunciIp, c.konfig.batas.daftarIp);
  if (!batas.boleh) return halamanBatas(c, 'Terlalu banyak pendaftaran', `Terlalu banyak pendaftaran dari jaringan ini. Coba lagi dalam ${teksTunggu(batas.tungguDetik)}.`, batas.tungguDetik);

  // Honeypot: manusia tidak melihat field "website".
  if ((b.get('website') || '').trim() !== '') {
    catatKejadian(c.db, kunciIp);
    return halamanDaftar(c, 400, {}, {}, 'Pendaftaran tidak dapat diproses. Muat ulang halaman lalu coba lagi.');
  }

  const h = validasi(SKEMA_DAFTAR, b);
  if (h.nilai.sandi && h.nilai.sandi !== (b.get('sandi_ulang') || '')) tambahGalat(h, 'sandi_ulang', 'Ulangan sandi tidak sama.');
  if (h.nilai.sandi && h.nilai.email && h.nilai.sandi.toLowerCase() === h.nilai.email) tambahGalat(h, 'sandi', 'Sandi tidak boleh sama dengan email.');
  if (!h.sah) return halamanDaftar(c, 422, h.mentah, h.galat);

  const ada = c.db.get('SELECT id FROM pengguna WHERE email = ?', h.nilai.email);
  if (ada) {
    catatKejadian(c.db, kunciIp);
    tambahGalat(h, 'email', 'Email ini sudah terdaftar. Silakan masuk, atau gunakan email lain.');
    return halamanDaftar(c, 422, h.mentah, h.galat);
  }

  // Catat SEBELUM scrypt (masih sinkron sejak periksaBatas) agar pendaftaran paralel dari satu IP
  // tidak lolos bersamaan melampaui batas 5 per jam.
  catatKejadian(c.db, kunciIp);
  const hash = await hashSandi(h.nilai.sandi);
  let id;
  try {
    id = c.db.sisip('pengguna', {
      email: h.nilai.email, nama: h.nilai.nama, hash_sandi: hash, peran: 'pengguna', profesi: h.nilai.profesi,
      provinsi: h.nilai.provinsi, aktif: 1
    });
  } catch (e) {
    if (/UNIQUE/i.test(String(e.message))) {
      tambahGalat(h, 'email', 'Email ini sudah terdaftar. Silakan masuk, atau gunakan email lain.');
      return halamanDaftar(c, 422, h.mentah, h.galat);
    }
    throw e;
  }
  catatAudit(c.db, { penggunaId: id, aksi: 'daftar', objek: 'pengguna', objekId: id, ip: c.ip });
  mulaiSesi(c, id);
  return c.alihkan('/aplikasi/', { t: 'ok', m: `Selamat datang, ${h.nilai.nama}! Mulailah dengan menambahkan lahan pertama Anda.` });
}

// ------------------------------------------------------------------ masuk

function halamanMasuk(c, status, { email = '', lanjut = '', pesan = '', galat = {} } = {}) {
  const form = formulir(c, {
    aksi: '/aplikasi/masuk',
    tombol: html`${ikon('pengguna')}<span>Masuk</span>`,
    isi: html`${pesan ? html`<div class="flash flash-error" role="alert">${pesan}</div>` : ''}
<input type="hidden" name="lanjut" value="${lanjut}">
<div class="form-grid">
${bidang({ nama: 'email', tipe: 'email', label: 'Email', nilai: email, galat: galat.email, wajib: true, maks: 254, attrs: { autocomplete: 'username', inputmode: 'email' } })}
${bidang({ nama: 'sandi', tipe: 'password', label: 'Sandi', galat: galat.sandi, wajib: true, attrs: { autocomplete: 'current-password', maxlength: 200 } })}
</div>`
  });
  c.render(status, {
    judul: 'Masuk',
    deskripsi: 'Masuk ke aplikasi pendataan usaha tani Serum78.',
    isi: bingkaiAuth(c, {
      judul: 'Masuk',
      remahRoti: [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Masuk' }],
      isi: html`${form}
<p class="small">Belum punya akun? <a href="/aplikasi/daftar">Daftar gratis</a>.</p>
<p class="small muted">Lupa sandi? Hubungi admin Serum78 atau penyuluh yang mengelola akun kelompok Anda untuk mengatur ulang sandi.</p>`
    })
  });
}

async function masuk(c) {
  if (c.pengguna) return c.alihkan(lanjutAman(c.query.get('lanjut') || (c.body && c.body.get('lanjut'))));
  if (c.metode !== 'POST') return halamanMasuk(c, 200, { lanjut: lanjutAman(c.query.get('lanjut')) });

  const b = c.body;
  const lanjut = lanjutAman(b.get('lanjut'));
  const h = validasi({ email: { tipe: 'email', label: 'Email', wajib: true }, sandi: { tipe: 'sandi', label: 'Sandi', periksaPanjang: false } }, b);
  if (!h.sah) return halamanMasuk(c, 422, { email: h.mentah.email, lanjut, galat: h.galat });

  const email = h.nilai.email;
  const kunciIpEmail = `masuk:${c.ip}:${email}`;
  const kunciIp = `masuk-ip:${c.ip}`;
  const b1 = periksaBatas(c.db, kunciIpEmail, c.konfig.batas.masukIpEmail);
  const b2 = periksaBatas(c.db, kunciIp, c.konfig.batas.masukIp);
  if (!b1.boleh || !b2.boleh) {
    const tunggu = Math.max(b1.tungguDetik, b2.tungguDetik);
    return halamanBatas(c, 'Terlalu banyak percobaan', `Terlalu banyak percobaan masuk yang gagal. Demi keamanan, coba lagi dalam ${teksTunggu(tunggu)}.`, tunggu);
  }

  // Percobaan dicatat SEBELUM scrypt (masih sinkron sejak periksaBatas): bila dicatat sesudah `await`,
  // puluhan permintaan paralel lolos pemeriksaan bersamaan sebelum satu pun tercatat. Catatan
  // dibatalkan bila sandi ternyata benar (yang dibatasi hanya percobaan gagal).
  const kejadian = [catatKejadian(c.db, kunciIpEmail), catatKejadian(c.db, kunciIp)];
  const p = c.db.get('SELECT id, nama, hash_sandi, aktif FROM pengguna WHERE email = ?', email);
  const cocok = await cocokSandi(h.nilai.sandi, p ? p.hash_sandi : null);
  if (!p || !cocok) {
    return halamanMasuk(c, 422, { email: h.mentah.email, lanjut, pesan: 'Email atau sandi salah.' });
  }
  hapusKejadianId(c.db, ...kejadian);
  if (!p.aktif) {
    return halamanMasuk(c, 403, { email: h.mentah.email, lanjut, pesan: 'Akun ini sedang dinonaktifkan. Hubungi admin Serum78.' });
  }
  hapusKejadian(c.db, kunciIpEmail);
  mulaiSesi(c, p.id);
  catatAudit(c.db, { penggunaId: p.id, aksi: 'masuk', objek: 'pengguna', objekId: p.id, ip: c.ip });
  return c.alihkan(lanjut, { t: 'ok', m: `Selamat datang kembali, ${p.nama}.` });
}

// ------------------------------------------------------------------ keluar

function keluar(c) {
  if (c.sesi) {
    catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'keluar', objek: 'pengguna', objekId: c.pengguna.id, ip: c.ip });
    hapusSesiHash(c.db, c.sesi.idHash);
  }
  c.hapusCookie(COOKIE_SESI, '/');
  // Kata cari Data Petani (bisa berupa nama petani; routes/petani.mjs) tidak boleh tertinggal di peramban bersama.
  // Selalu dikirim: peramban tidak mengirim cookie ber-Path=/aplikasi/petani ke /aplikasi/keluar.
  c.hapusCookie('s78_cari_petani', '/aplikasi/petani');
  c.sesi = null;
  c.pengguna = null;
  return c.alihkan('/aplikasi/', { t: 'ok', m: 'Anda telah keluar. Sampai jumpa!' });
}

export function daftarkan(r) {
  r.form('/aplikasi/daftar', daftar, { auth: 'tamu', csrf: 'tamu' });
  r.form('/aplikasi/masuk', masuk, { auth: 'tamu', csrf: 'tamu' });
  r.post('/aplikasi/keluar', keluar, { auth: 'bebas', tanpaSesi: '/aplikasi/' });
}
