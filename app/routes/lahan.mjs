// CRUD lahan.
import { html, angka, luas, tglPendek, nilaiInput, nilaiKoordinat } from '../lib/html.mjs';
import { validasi, tambahGalat } from '../lib/validasi.mjs';
import { catatAudit } from '../lib/db.mjs';
import { lahanMilik, hapusMilik, perbaruiMilik } from '../lib/milik.mjs';
import { JENIS_LAHAN, KEPEMILIKAN, SUMBER_AIR, STATUS_MUSIM, METODE_UJI, WARNA_STATUS, label } from '../lib/opsi.mjs';
import { PROVINSI, NAMA_PROVINSI } from '../lib/wilayah.mjs';
import { bidang, formulir, ringkasGalat, keteranganWajib, kosong, ikon, faktaGrid, tabel, lencana } from '../lib/tampilan.mjs';
import { ringkasTafsir } from '../lib/tafsir-tanah.mjs';

export function skemaLahan() {
  return {
    nama: { tipe: 'teks', label: 'Nama lahan', wajib: true, maks: 120 },
    luas_m2: { tipe: 'luas', label: 'Luas lahan', wajib: true, lebihDari: 0, maks: 1e9 },
    jenis_lahan: { tipe: 'enum', label: 'Jenis lahan', wajib: true, pilihan: JENIS_LAHAN },
    jenis_tanah: { tipe: 'teks', label: 'Jenis tanah', maks: 80 },
    kepemilikan: { tipe: 'enum', label: 'Kepemilikan lahan', pilihan: KEPEMILIKAN },
    ketinggian_mdpl: { tipe: 'angka', label: 'Ketinggian', min: -100, maks: 6000 },
    lat: { tipe: 'koordinat', label: 'Lintang (latitude)', min: -90, maks: 90 },
    lng: { tipe: 'koordinat', label: 'Bujur (longitude)', min: -180, maks: 180 },
    desa: { tipe: 'teks', label: 'Desa/kelurahan', maks: 80 },
    kecamatan: { tipe: 'teks', label: 'Kecamatan', maks: 80 },
    kabupaten: { tipe: 'teks', label: 'Kabupaten/kota', maks: 80 },
    provinsi: { tipe: 'enum', label: 'Provinsi', pilihan: NAMA_PROVINSI },
    sumber_air: { tipe: 'teks', label: 'Sumber air', maks: 80 },
    catatan: { tipe: 'teks', label: 'Catatan', maks: 2000, multibaris: true }
  };
}

/** Jenis tanah: bila cocok dengan nama/slug/nama lain di tanah.json simpan slug-nya, selain itu teks. */
function bakukanTanah(data, teks) {
  if (!teks) return null;
  const t = teks.trim().toLowerCase();
  const x = data.tanahDaftar().find((d) => d.slug === t || String(d.nama).toLowerCase() === t || (d.nama_lain || []).some((n) => String(n).toLowerCase() === t));
  return x ? x.slug : teks;
}

export function namaTanah(data, nilai) {
  if (!nilai) return null;
  const t = data.tanah(nilai);
  return t ? { nama: t.nama, halaman: t.halaman || null } : { nama: nilai, halaman: null };
}

function formLahan(c, { aksi, m, g, batal, tombol }) {
  const satuan = c.data.satuanLuas();
  const tanah = c.data.tanahDaftar().map((t) => t.nama);
  const nilaiTanah = m.jenis_tanah && c.data.tanah(m.jenis_tanah) ? c.data.tanah(m.jenis_tanah).nama : m.jenis_tanah;
  return formulir(c, {
    aksi, tombol, batal,
    isi: html`${ringkasGalat(g)}${keteranganWajib()}
<fieldset><legend>Identitas lahan</legend><div class="form-grid">
${bidang({ nama: 'nama', label: 'Nama lahan', nilai: m.nama, galat: g.nama, wajib: true, maks: 120, hint: 'Mis. Sawah Bendungan, Kebun Kopi Atas.' })}
${bidang({ nama: 'luas_m2', tipe: 'luas', label: 'Luas lahan', nilai: m.luas_m2, nilaiSatuan: m.luas_m2_satuan, satuanLuas: satuan, galat: g.luas_m2, wajib: true, hint: 'Pilih satuan: m², are, ha, atau satuan lokal. Disimpan dalam m².' })}
${bidang({ nama: 'jenis_lahan', tipe: 'select', label: 'Jenis lahan', pilihan: JENIS_LAHAN, kosong: 'Pilih jenis lahan', nilai: m.jenis_lahan, galat: g.jenis_lahan, wajib: true })}
${bidang({ nama: 'kepemilikan', tipe: 'select', label: 'Kepemilikan lahan', pilihan: KEPEMILIKAN, kosong: '— Tidak diisi —', nilai: m.kepemilikan, galat: g.kepemilikan })}
${bidang({ nama: 'jenis_tanah', label: 'Jenis tanah', nilai: nilaiTanah, galat: g.jenis_tanah, maks: 80, daftarSaran: tanah, hint: html`Pilih dari daftar atau tulis sendiri. Lihat <a href="/tanah/jenis-tanah-indonesia/">jenis tanah Indonesia</a>.` })}
${bidang({ nama: 'sumber_air', label: 'Sumber air', nilai: m.sumber_air, galat: g.sumber_air, maks: 80, daftarSaran: SUMBER_AIR })}
</div></fieldset>
<fieldset><legend>Lokasi</legend><div class="form-grid">
${bidang({ nama: 'desa', label: 'Desa/kelurahan', nilai: m.desa, galat: g.desa, maks: 80 })}
${bidang({ nama: 'kecamatan', label: 'Kecamatan', nilai: m.kecamatan, galat: g.kecamatan, maks: 80 })}
${bidang({ nama: 'kabupaten', label: 'Kabupaten/kota', nilai: m.kabupaten, galat: g.kabupaten, maks: 80 })}
${bidang({ nama: 'provinsi', tipe: 'select', label: 'Provinsi', pilihan: PROVINSI.map((p) => ({ nilai: p.nama, label: p.nama })), kosong: '— Pilih —', nilai: m.provinsi, galat: g.provinsi })}
${bidang({ nama: 'lat', label: 'Lintang (latitude)', nilai: m.lat, galat: g.lat, maks: 20, attrs: { autocomplete: 'off', spellcheck: 'false' }, hint: 'Titik desimal; selatan khatulistiwa bernilai negatif, mis. -7.250445' })}
${bidang({ nama: 'lng', label: 'Bujur (longitude)', nilai: m.lng, galat: g.lng, maks: 20, attrs: { autocomplete: 'off', spellcheck: 'false' }, hint: 'Mis. 110.408329' })}
${bidang({ nama: 'ketinggian_mdpl', tipe: 'angka', label: 'Ketinggian', satuan: 'm dpl', nilai: m.ketinggian_mdpl, galat: g.ketinggian_mdpl })}
<div class="field span-all gps-kotak" data-gps hidden><button type="button" class="btn btn-secondary" data-gps-tombol>${ikon('lokasi')}Ambil lokasi GPS</button><span class="hint" data-gps-status aria-live="polite">Mengisi lintang, bujur, dan ketinggian (bila tersedia) dari ponsel/peramban.</span></div>
</div></fieldset>
<fieldset><legend>Catatan</legend>
${bidang({ nama: 'catatan', tipe: 'textarea', label: 'Catatan', nilai: m.catatan, galat: g.catatan, maks: 2000, lebar: true, hint: 'Riwayat lahan, kendala (banjir, kekeringan, salinitas), dsb.' })}
</fieldset>`
  });
}

function nilaiForm(r) {
  return {
    ...r,
    luas_m2: nilaiInput(r.luas_m2), luas_m2_satuan: 'm2', ketinggian_mdpl: nilaiInput(r.ketinggian_mdpl),
    lat: nilaiKoordinat(r.lat), lng: nilaiKoordinat(r.lng)
  };
}

function validasiLahan(c) {
  const h = validasi(skemaLahan(), c.body, { satuanLuas: c.data.faktorLuas() });
  if ((h.nilai.lat === null) !== (h.nilai.lng === null) && !h.galat.lat && !h.galat.lng) {
    tambahGalat(h, h.nilai.lat === null ? 'lat' : 'lng', 'Isi lintang dan bujur sekaligus (atau kosongkan keduanya).');
  }
  if (h.sah) h.nilai.jenis_tanah = bakukanTanah(c.data, h.nilai.jenis_tanah);
  return h;
}

// ------------------------------------------------------------------ rute

function daftar(c) {
  const uid = c.pengguna.id;
  const rows = c.db.all(`SELECT l.*,
      (SELECT COUNT(*) FROM musim_tanam m WHERE m.lahan_id = l.id) AS n_musim,
      (SELECT COUNT(*) FROM musim_tanam m WHERE m.lahan_id = l.id AND m.status = 'berjalan') AS n_berjalan,
      (SELECT COUNT(*) FROM uji_tanah u WHERE u.lahan_id = l.id) AS n_uji,
      (SELECT MAX(u.tanggal) FROM uji_tanah u WHERE u.lahan_id = l.id) AS uji_akhir
    FROM lahan l WHERE l.pengguna_id = ? ORDER BY l.nama COLLATE NOCASE, l.id`, uid);
  const total = rows.reduce((s, r) => s + r.luas_m2, 0);
  const isi = rows.length
    ? html`<p class="muted">${rows.length} lahan · total ${luas(total)}</p>
<div class="cards">${rows.map((r) => html`<a class="card" href="/aplikasi/lahan/${r.id}">
<div class="card-top"><span class="ico-box soil">${ikon('luas', '')}</span><h3>${r.nama}</h3></div>
<p>${luas(r.luas_m2)} · ${label(JENIS_LAHAN, r.jenis_lahan)}</p>
${[r.desa, r.kecamatan, r.kabupaten].some(Boolean) ? html`<p>${[r.desa, r.kecamatan, r.kabupaten].filter(Boolean).join(', ')}</p>` : ''}
<span class="card-meta"><span>${r.n_musim} musim${r.n_berjalan ? ` (${r.n_berjalan} berjalan)` : ''}</span><span>${r.n_uji} uji tanah${r.uji_akhir ? ` · ${tglPendek(r.uji_akhir)}` : ''}</span></span>
</a>`)}</div>`
    : kosong('Belum ada lahan. Tambah lahan pertama Anda — cukup nama dan luasnya.', html`<a class="btn" href="/aplikasi/lahan/baru">${ikon('luas')}Tambah lahan pertama Anda</a>`);
  c.halaman({
    judul: 'Lahan saya', aktif: 'lahan',
    remahRoti: [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Lahan' }],
    aksi: rows.length ? html`<a class="btn" href="/aplikasi/lahan/baru">${ikon('luas')}Tambah lahan</a>` : '',
    isi
  });
}

function baru(c) {
  const remahRoti = [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Lahan', url: '/aplikasi/lahan' }, { nama: 'Tambah lahan' }];
  if (c.metode !== 'POST') {
    return c.halaman({ judul: 'Tambah lahan', aktif: 'lahan', remahRoti, isi: formLahan(c, { aksi: '/aplikasi/lahan/baru', m: { luas_m2_satuan: 'm2' }, g: {}, batal: '/aplikasi/lahan', tombol: 'Simpan lahan' }) });
  }
  const h = validasiLahan(c);
  if (!h.sah) return c.halaman({ status: 422, judul: 'Tambah lahan', aktif: 'lahan', remahRoti, isi: formLahan(c, { aksi: '/aplikasi/lahan/baru', m: h.mentah, g: h.galat, batal: '/aplikasi/lahan', tombol: 'Simpan lahan' }) });
  const id = c.db.sisip('lahan', { ...h.nilai, pengguna_id: c.pengguna.id });
  catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'buat', objek: 'lahan', objekId: id, ip: c.ip });
  return c.alihkan(`/aplikasi/lahan/${id}`, { t: 'ok', m: `Lahan “${h.nilai.nama}” disimpan. Selanjutnya catat uji tanah atau buat musim tanam.` });
}

function detail(c) {
  const uid = c.pengguna.id;
  const l = lahanMilik(c.db, c.params.id, uid);
  const uji = c.db.all('SELECT * FROM uji_tanah WHERE lahan_id = ? ORDER BY tanggal DESC, id DESC', l.id);
  const musim = c.db.all(`SELECT m.*, (SELECT SUM(p.hasil_kg) FROM panen p WHERE p.musim_id = m.id) AS hasil_kg
    FROM musim_tanam m WHERE m.lahan_id = ? ORDER BY COALESCE(m.tanggal_tanam, m.tanggal_semai, substr(m.dibuat, 1, 10)) DESC, m.id DESC`, l.id);
  const tanah = namaTanah(c.data, l.jenis_tanah);
  const kriteria = c.data.kriteria();
  const lokasi = [l.desa, l.kecamatan, l.kabupaten, l.provinsi].filter(Boolean).join(', ');
  const adaKoordinat = Number.isFinite(l.lat) && Number.isFinite(l.lng);
  const lat = adaKoordinat ? nilaiKoordinat(l.lat) : '';
  const lng = adaKoordinat ? nilaiKoordinat(l.lng) : '';
  const peta = adaKoordinat ? html`<div class="btn-row">
<a class="btn btn-sm btn-secondary" href="https://www.openstreetmap.org/?mlat=${lat}&amp;mlon=${lng}#map=17/${lat}/${lng}" rel="noopener noreferrer">${ikon('lokasi')}OpenStreetMap</a>
<a class="btn btn-sm btn-secondary" href="https://www.google.com/maps?q=${lat},${lng}" rel="noopener noreferrer">${ikon('lokasi')}Google Maps</a></div>` : '';

  const info = faktaGrid([
    ['Luas', luas(l.luas_m2)],
    ['Jenis lahan', label(JENIS_LAHAN, l.jenis_lahan)],
    ['Jenis tanah', tanah ? (tanah.halaman ? html`<a href="${tanah.halaman}">${tanah.nama}</a>` : tanah.nama) : null],
    ['Kepemilikan', l.kepemilikan ? label(KEPEMILIKAN, l.kepemilikan) : null],
    ['Sumber air', l.sumber_air],
    ['Ketinggian', Number.isFinite(l.ketinggian_mdpl) ? `${angka(l.ketinggian_mdpl, 0)} m dpl` : null],
    ['Lokasi', lokasi || null],
    ['Koordinat', adaKoordinat ? `${lat}, ${lng}` : null]
  ]);

  const daftarUji = uji.length
    ? tabel({
      responsif: true,
      kolom: [{ label: 'Tanggal' }, { label: 'Metode' }, { label: 'Ringkasan tafsir' }],
      baris: uji.map((u) => {
        const t = ringkasTafsir(u, kriteria);
        return [html`<a href="/aplikasi/uji-tanah/${u.id}">${tglPendek(u.tanggal)}</a>`, label(METODE_UJI, u.metode),
          t.length ? html`<span class="lencana-baris">${t.map((x) => html`<span class="badge ${x.warna}">${x.id === 'ph_h2o' ? 'pH' : x.label.split(' ')[0]}: ${x.kelas}</span>`)}</span>` : html`<span class="muted">—</span>`];
      })
    })
    : html`<p class="muted">Belum ada uji tanah. Hasil uji tanah membantu menentukan dosis pupuk dan kebutuhan kapur.</p>`;

  const daftarMusim = musim.length
    ? tabel({
      responsif: true,
      kolom: [{ label: 'Komoditas' }, { label: 'Musim' }, { label: 'Tanam' }, { label: 'Luas', num: true }, { label: 'Status' }, { label: 'Hasil', num: true }],
      baris: musim.map((m) => [html`<a href="/aplikasi/musim/${m.id}">${m.komoditas_label}</a>${m.varietas ? html`<br><span class="small muted">${m.varietas}</span>` : ''}`,
        m.musim || '–', tglPendek(m.tanggal_tanam), `${angka(m.luas_tanam_m2, 0)} m²`, lencana(label(STATUS_MUSIM, m.status), WARNA_STATUS[m.status]),
        m.hasil_kg !== null ? `${angka(m.hasil_kg)} kg` : '–'])
    })
    : html`<p class="muted">Belum ada musim tanam di lahan ini.</p>`;

  c.halaman({
    judul: l.nama, aktif: 'lahan',
    remahRoti: [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Lahan', url: '/aplikasi/lahan' }, { nama: l.nama }],
    aksi: html`<a class="btn btn-sm btn-secondary" href="/aplikasi/lahan/${l.id}/ubah">Ubah</a><a class="btn btn-sm btn-ghost" href="/aplikasi/lahan/${l.id}/hapus">Hapus</a>`,
    isi: html`${info}${peta}
${l.catatan ? html`<div class="box catatan-teks"><h2 class="h-kecil">Catatan</h2><p>${l.catatan}</p></div>` : ''}
<section aria-labelledby="h-musim"><div class="section-title"><h2 id="h-musim">Musim tanam</h2><a class="btn btn-sm" href="/aplikasi/lahan/${l.id}/musim/baru">${ikon('kalender')}Musim tanam baru</a></div>${daftarMusim}</section>
<section aria-labelledby="h-uji"><div class="section-title"><h2 id="h-uji">Uji tanah</h2><a class="btn btn-sm" href="/aplikasi/lahan/${l.id}/uji-tanah/baru">${ikon('tanah')}Tambah uji tanah</a></div>${daftarUji}
<p class="small muted">Panduan: <a href="/tanah/uji-tanah/">cara mengambil contoh tanah</a> · <a href="/tanah/membaca-hasil-uji-tanah/">membaca hasil uji tanah</a>.</p></section>`
  });
}

function ubah(c) {
  const l = lahanMilik(c.db, c.params.id, c.pengguna.id);
  const remahRoti = [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Lahan', url: '/aplikasi/lahan' }, { nama: l.nama, url: `/aplikasi/lahan/${l.id}` }, { nama: 'Ubah' }];
  const aksi = `/aplikasi/lahan/${l.id}/ubah`;
  if (c.metode !== 'POST') return c.halaman({ judul: `Ubah lahan`, aktif: 'lahan', remahRoti, isi: formLahan(c, { aksi, m: nilaiForm(l), g: {}, batal: `/aplikasi/lahan/${l.id}`, tombol: 'Simpan perubahan' }) });
  const h = validasiLahan(c);
  if (!h.sah) return c.halaman({ status: 422, judul: 'Ubah lahan', aktif: 'lahan', remahRoti, isi: formLahan(c, { aksi, m: h.mentah, g: h.galat, batal: `/aplikasi/lahan/${l.id}`, tombol: 'Simpan perubahan' }) });
  perbaruiMilik(c.db, 'lahan', l.id, c.pengguna.id, h.nilai);
  catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'ubah', objek: 'lahan', objekId: l.id, ip: c.ip });
  return c.alihkan(`/aplikasi/lahan/${l.id}`, { t: 'ok', m: 'Perubahan lahan disimpan.' });
}

function hapus(c) {
  const uid = c.pengguna.id;
  const l = lahanMilik(c.db, c.params.id, uid);
  if (c.metode === 'POST') {
    hapusMilik(c.db, 'lahan', l.id, uid);
    catatAudit(c.db, { penggunaId: uid, aksi: 'hapus', objek: 'lahan', objekId: l.id, ip: c.ip });
    return c.alihkan('/aplikasi/lahan', { t: 'ok', m: `Lahan “${l.nama}” beserta datanya telah dihapus.` });
  }
  const n = c.db.get(`SELECT (SELECT COUNT(*) FROM musim_tanam WHERE lahan_id = ?) AS musim, (SELECT COUNT(*) FROM uji_tanah WHERE lahan_id = ?) AS uji,
    (SELECT COUNT(*) FROM panen p JOIN musim_tanam m ON m.id = p.musim_id WHERE m.lahan_id = ?) AS panen`, l.id, l.id, l.id);
  c.halaman({
    judul: 'Hapus lahan', aktif: 'lahan',
    remahRoti: [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Lahan', url: '/aplikasi/lahan' }, { nama: l.nama, url: `/aplikasi/lahan/${l.id}` }, { nama: 'Hapus' }],
    isi: html`<div class="callout danger"><p class="callout-title">${ikon('peringatan')}Hapus “${l.nama}”?</p>
<p>Lahan ini beserta <strong>${n.musim}</strong> musim tanam (termasuk semua kegiatan, pengamatan OPT, dan <strong>${n.panen}</strong> catatan panen) serta <strong>${n.uji}</strong> uji tanah akan dihapus permanen.</p></div>
${formulir(c, { aksi: `/aplikasi/lahan/${l.id}/hapus`, tombol: 'Ya, hapus lahan', tombolKelas: 'btn btn-danger', batal: `/aplikasi/lahan/${l.id}`, isi: html`` })}`
  });
}

export function daftarkan(r) {
  r.get('/aplikasi/lahan', daftar);
  r.form('/aplikasi/lahan/baru', baru);
  r.get('/aplikasi/lahan/:id', detail);
  r.form('/aplikasi/lahan/:id/ubah', ubah);
  r.form('/aplikasi/lahan/:id/hapus', hapus);
}
