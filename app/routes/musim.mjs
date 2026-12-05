// CRUD musim tanam + rencana kebutuhan + realisasi + analisis usaha tani.
import { html, raw, angka, rupiah, tglPendek, luas, nilaiInput, potong } from '../lib/html.mjs';
import { validasi, tambahGalat } from '../lib/validasi.mjs';
import { catatAudit } from '../lib/db.mjs';
import { lahanMilik, musimMilik, hapusMilik, perbaruiMilik } from '../lib/milik.mjs';
import { STATUS_MUSIM, WARNA_STATUS, JENIS_KEGIATAN, JENIS_OPT, MUSIM_SARAN, label } from '../lib/opsi.mjs';
import { bidang, formulir, ringkasGalat, keteranganWajib, ikon, faktaGrid, tabel, lencana, kosong, kotakStat, paginasi, inputCsrf } from '../lib/tampilan.mjs';
import { ringkasMusim, rencanaKebutuhan, perkiraanPanen, haraRealisasi, tHa } from '../lib/ringkasan.mjs';
import { cariPola } from '../lib/data-situs.mjs';
import { LABEL_HARA, fmtRentang, fmtRentangJumlah } from '../../src/assets/js/agro.js';

const KELOMPOK_KOMODITAS = { pangan: 'Tanaman pangan', hortikultura: 'Hortikultura', perkebunan: 'Perkebunan' };
const rentangTeks = (r, d) => (r ? fmtRentang(r, d) : '–');

export function opsiKomoditas(data) {
  const daftar = data.komoditasDaftar();
  const out = [];
  for (const [kel, nama] of Object.entries(KELOMPOK_KOMODITAS)) {
    const opsi = daftar.filter((k) => k.kelompok === kel).map((k) => ({ nilai: k.slug, label: k.nama }));
    if (opsi.length) out.push({ grup: nama, opsi });
  }
  const sisa = daftar.filter((k) => !KELOMPOK_KOMODITAS[k.kelompok]).map((k) => ({ nilai: k.slug, label: k.nama }));
  if (sisa.length) out.push({ grup: 'Komoditas lain', opsi: sisa });
  out.push({ nilai: 'lainnya', label: 'Lainnya (tulis nama komoditas)' });
  return out;
}

function opsiPola(data, terpilih) {
  const daftar = data.komoditasDaftar().filter((k) => (k.pola_tanam || []).length);
  const urut = terpilih ? [...daftar.filter((k) => k.slug === terpilih), ...daftar.filter((k) => k.slug !== terpilih)] : daftar;
  const out = urut.map((k) => ({
    grup: k.nama, data: k.slug, terpilih: k.slug === terpilih,
    opsi: k.pola_tanam.map((p) => ({ nilai: p.id, label: `${p.nama}${p.default ? ' — acuan' : ''}` }))
  }));
  out.push({ nilai: 'lainnya', label: 'Lainnya — tulis di kolom jarak tanam' });
  return out;
}

function skemaMusim(c, lama) {
  const slugs = c.data.komoditasDaftar().map((k) => k.slug);
  // Komoditas lama yang sudah tidak ada di data situs tetap boleh dipertahankan saat mengubah musim.
  if (lama && lama.komoditas && lama.komoditas !== 'lainnya' && !slugs.includes(lama.komoditas)) slugs.push(lama.komoditas);
  return {
    komoditas: { tipe: 'enum', label: 'Komoditas', wajib: true, pilihan: [...slugs, 'lainnya'] },
    komoditas_label: { tipe: 'teks', label: 'Nama komoditas', maks: 80 },
    varietas: { tipe: 'teks', label: 'Varietas', maks: 80 },
    musim: { tipe: 'teks', label: 'Musim', maks: 60 },
    tanggal_semai: { tipe: 'tanggal', label: 'Tanggal semai' },
    tanggal_tanam: { tipe: 'tanggal', label: 'Tanggal tanam' },
    tanggal_panen_rencana: { tipe: 'tanggal', label: 'Rencana panen' },
    luas_tanam_m2: { tipe: 'luas', label: 'Luas tanam', wajib: true, lebihDari: 0, maks: 1e9 },
    pola_tanam: { tipe: 'teks', label: 'Pola tanam', maks: 60 },
    jarak_tanam: { tipe: 'teks', label: 'Jarak tanam', maks: 60 },
    jumlah_bibit: { tipe: 'angka', label: 'Jumlah bibit ditanam', min: 0, maks: 1e10 },
    sumber_benih: { tipe: 'teks', label: 'Sumber benih', maks: 120 },
    status: { tipe: 'enum', label: 'Status', wajib: true, pilihan: STATUS_MUSIM },
    bagikan_riset: { tipe: 'centang', label: 'Bagikan untuk riset' },
    catatan: { tipe: 'teks', label: 'Catatan', maks: 2000, multibaris: true }
  };
}

function validasiMusim(c, lahan, lama = null) {
  const h = validasi(skemaMusim(c, lama), c.body, { satuanLuas: c.data.faktorLuas() });
  const n = h.nilai;
  const k = n.komoditas && n.komoditas !== 'lainnya' ? c.data.komoditas(n.komoditas) : null;
  if (n.komoditas === 'lainnya') {
    if (!n.komoditas_label) tambahGalat(h, 'komoditas_label', 'Tulis nama komoditas bila memilih “Lainnya”.');
    if (n.pola_tanam && n.pola_tanam !== 'lainnya') tambahGalat(h, 'pola_tanam', 'Untuk komoditas lain, pilih “Lainnya” lalu tulis jarak tanam.');
  } else if (k) {
    n.komoditas_label = k.nama;
    if (n.pola_tanam && n.pola_tanam !== 'lainnya' && !cariPola(k, n.pola_tanam)) tambahGalat(h, 'pola_tanam', `Pola tanam ini bukan pilihan untuk ${k.nama}. Pilih dari kelompok ${k.nama}.`);
  } else if (n.komoditas && lama && n.komoditas === lama.komoditas) {
    // Komoditas tidak lagi ada di data situs: pertahankan nama & pola yang tersimpan.
    n.komoditas_label = lama.komoditas_label || n.komoditas;
    if (n.pola_tanam && n.pola_tanam !== lama.pola_tanam && n.pola_tanam !== 'lainnya') n.pola_tanam = lama.pola_tanam;
  }
  if (n.luas_tanam_m2 && lahan && n.luas_tanam_m2 > lahan.luas_m2 * 1.005) tambahGalat(h, 'luas_tanam_m2', `Luas tanam tidak boleh melebihi luas lahan (${angka(lahan.luas_m2, 0)} m²).`);
  if (n.tanggal_semai && n.tanggal_tanam && n.tanggal_tanam < n.tanggal_semai) tambahGalat(h, 'tanggal_tanam', 'Tanggal tanam tidak boleh sebelum tanggal semai.');
  const awal = n.tanggal_tanam || n.tanggal_semai;
  if (n.tanggal_panen_rencana && awal && n.tanggal_panen_rencana < awal) tambahGalat(h, 'tanggal_panen_rencana', 'Rencana panen tidak boleh sebelum tanggal tanam/semai.');
  if (n.pola_tanam === '') n.pola_tanam = null;
  return h;
}

function formMusim(c, { aksi, m, g, batal, tombol, lama = null }) {
  const satuan = c.data.satuanLuas();
  const opsiK = opsiKomoditas(c.data);
  if (lama && lama.komoditas !== 'lainnya' && !c.data.komoditas(lama.komoditas)) {
    opsiK.splice(opsiK.length - 1, 0, { nilai: lama.komoditas, label: `${lama.komoditas_label || lama.komoditas} (tersimpan)` });
  }
  const adaData = c.data.komoditasDaftar().length > 0;
  return formulir(c, {
    aksi, tombol, batal,
    attrs: { 'data-form-musim': '' },
    isi: html`${ringkasGalat(g)}${keteranganWajib()}
<fieldset><legend>Komoditas</legend><div class="form-grid">
${bidang({ nama: 'komoditas', tipe: 'select', label: 'Komoditas', pilihan: opsiK, kosong: 'Pilih komoditas', nilai: m.komoditas, galat: g.komoditas, wajib: true, hint: adaData ? html`Data komoditas dari <a href="/pangan/">ensiklopedia Serum78</a>.` : 'Data komoditas belum tersedia; pilih “Lainnya”.' })}
<div data-komoditas-lain>${bidang({ nama: 'komoditas_label', label: 'Nama komoditas (bila “Lainnya”)', nilai: m.komoditas === 'lainnya' ? m.komoditas_label : '', galat: g.komoditas_label, maks: 80 })}</div>
${bidang({ nama: 'varietas', label: 'Varietas', nilai: m.varietas, galat: g.varietas, maks: 80, hint: 'Mis. Inpari 32, Bima 20, Lokal.' })}
${bidang({ nama: 'musim', label: 'Musim', nilai: m.musim, galat: g.musim, maks: 60, daftarSaran: MUSIM_SARAN, hint: 'Mis. MT I 2026 atau Rendeng 2026/2027.' })}
${bidang({ nama: 'status', tipe: 'select', label: 'Status', pilihan: STATUS_MUSIM, nilai: m.status || 'rencana', galat: g.status, wajib: true })}
</div></fieldset>
<fieldset><legend>Tanam</legend><div class="form-grid">
${bidang({ nama: 'luas_tanam_m2', tipe: 'luas', label: 'Luas tanam', nilai: m.luas_tanam_m2, nilaiSatuan: m.luas_tanam_m2_satuan, satuanLuas: satuan, galat: g.luas_tanam_m2, wajib: true })}
${bidang({ nama: 'pola_tanam', tipe: 'select', label: 'Pola tanam', pilihan: opsiPola(c.data, m.komoditas), kosong: 'Pakai pola acuan komoditas', nilai: m.pola_tanam, galat: g.pola_tanam, hint: 'Pilih pola dari kelompok komoditas yang sama.' })}
${bidang({ nama: 'jarak_tanam', label: 'Jarak tanam', nilai: m.jarak_tanam, galat: g.jarak_tanam, maks: 60, hint: 'Opsional, mis. 25 x 25 cm atau 3 x 3 m.' })}
${bidang({ nama: 'tanggal_semai', tipe: 'date', label: 'Tanggal semai', nilai: m.tanggal_semai, galat: g.tanggal_semai })}
${bidang({ nama: 'tanggal_tanam', tipe: 'date', label: 'Tanggal tanam', nilai: m.tanggal_tanam, galat: g.tanggal_tanam })}
${bidang({ nama: 'tanggal_panen_rencana', tipe: 'date', label: 'Rencana panen', nilai: m.tanggal_panen_rencana, galat: g.tanggal_panen_rencana })}
${bidang({ nama: 'jumlah_bibit', tipe: 'angka', label: 'Jumlah bibit ditanam', nilai: m.jumlah_bibit, galat: g.jumlah_bibit, hint: 'Opsional: batang/bibit/benih yang benar-benar ditanam.' })}
${bidang({ nama: 'sumber_benih', label: 'Sumber benih', nilai: m.sumber_benih, galat: g.sumber_benih, maks: 120, hint: 'Mis. benih bersertifikat label biru, penangkar, swadaya.' })}
</div>
<div class="pratinjau-musim" data-pratinjau-musim aria-live="polite" hidden></div>
</fieldset>
<fieldset><legend>Lainnya</legend><div class="form-grid">
${bidang({ nama: 'bagikan_riset', tipe: 'centang', label: 'Bagikan ringkasan panen musim ini secara anonim untuk riset', nilai: m.bagikan_riset, galat: g.bagikan_riset, hint: html`Yang dibagikan hanya komoditas, provinsi lahan, dan produktivitas — tanpa nama, email, koordinat, atau nama lahan. Lihat <a href="/aplikasi/bantuan#privasi">privasi</a>.` })}
${bidang({ nama: 'catatan', tipe: 'textarea', label: 'Catatan', nilai: m.catatan, galat: g.catatan, maks: 2000, lebar: true })}
</div></fieldset>`
  });
}

function nilaiForm(m) {
  return { ...m, luas_tanam_m2: nilaiInput(m.luas_tanam_m2), luas_tanam_m2_satuan: 'm2', jumlah_bibit: nilaiInput(m.jumlah_bibit), pola_tanam: m.pola_tanam || '' };
}

const remahLahan = (id, nama) => [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Lahan', url: '/aplikasi/lahan' }, { nama, url: `/aplikasi/lahan/${id}` }];
const namaMusim = (m) => `${m.komoditas_label || m.komoditas}${m.musim ? ' · ' + m.musim : ''}`;

// ------------------------------------------------------------------ daftar

function daftar(c) {
  const uid = c.pengguna.id;
  const status = STATUS_MUSIM.some((s) => s.nilai === c.query.get('status')) ? c.query.get('status') : '';
  const qk = c.query.get('komoditas') || '';
  const kom = /^[a-z0-9-]{1,64}$/.test(qk) ? qk : '';
  const hal = Math.max(1, Math.min(10000, Number.parseInt(c.query.get('hal') || '1', 10) || 1));
  const per = 25;
  const syarat = ['l.pengguna_id = ?'];
  const param = [uid];
  if (status) { syarat.push('m.status = ?'); param.push(status); }
  if (kom) { syarat.push('m.komoditas = ?'); param.push(kom); }
  const where = syarat.join(' AND ');
  const total = Number(c.db.nilai(`SELECT COUNT(*) FROM musim_tanam m JOIN lahan l ON l.id = m.lahan_id WHERE ${where}`, ...param));
  const rows = c.db.all(`SELECT m.*, l.nama AS lahan_nama,
      (SELECT SUM(p.hasil_kg) FROM panen p WHERE p.musim_id = m.id) AS hasil_kg,
      (SELECT SUM(p.luas_panen_m2) FROM panen p WHERE p.musim_id = m.id) AS luas_panen,
      (SELECT SUM(k.biaya_rp) FROM kegiatan k WHERE k.musim_id = m.id) AS biaya
    FROM musim_tanam m JOIN lahan l ON l.id = m.lahan_id WHERE ${where}
    ORDER BY COALESCE(m.tanggal_tanam, m.tanggal_semai, substr(m.dibuat, 1, 10)) DESC, m.id DESC LIMIT ? OFFSET ?`, ...param, per, (hal - 1) * per);
  const komUser = c.db.all(`SELECT m.komoditas, MAX(m.komoditas_label) AS label, COUNT(*) AS n FROM musim_tanam m JOIN lahan l ON l.id = m.lahan_id
    WHERE l.pengguna_id = ? GROUP BY m.komoditas ORDER BY label`, uid);
  const adaLahan = Number(c.db.nilai('SELECT COUNT(*) FROM lahan WHERE pengguna_id = ?', uid)) > 0;

  const filter = html`<form method="get" action="/aplikasi/musim" class="filter-bar">
<div class="field"><label for="f-status">Status</label><select id="f-status" name="status"><option value="">Semua status</option>${STATUS_MUSIM.map((s) => html`<option value="${s.nilai}"${s.nilai === status ? raw(' selected') : ''}>${s.label}</option>`)}</select></div>
<div class="field"><label for="f-komoditas">Komoditas</label><select id="f-komoditas" name="komoditas"><option value="">Semua komoditas</option>${komUser.map((k) => html`<option value="${k.komoditas}"${k.komoditas === kom ? raw(' selected') : ''}>${k.komoditas === 'lainnya' ? 'Lainnya' : k.label} (${k.n})</option>`)}</select></div>
<div class="field field-tombol"><button type="submit" class="btn btn-secondary">Terapkan</button></div>
</form>`;

  let isi;
  if (!total && !status && !kom) {
    isi = adaLahan
      ? kosong('Belum ada musim tanam. Buat musim tanam untuk mulai mencatat kegiatan dan panen.', html`<a class="btn" href="/aplikasi/musim/baru">${ikon('kalender')}Buat musim tanam</a>`)
      : kosong('Tambahkan lahan terlebih dahulu, lalu buat musim tanam di lahan tersebut.', html`<a class="btn" href="/aplikasi/lahan/baru">${ikon('luas')}Tambah lahan pertama Anda</a>`);
  } else {
    const q = (h) => `/aplikasi/musim?${new URLSearchParams({ ...(status ? { status } : {}), ...(kom ? { komoditas: kom } : {}), hal: String(h) })}`;
    isi = html`${filter}
<p class="small muted">${total} musim tanam${status || kom ? ' sesuai saringan' : ''}.</p>
${rows.length ? tabel({
    responsif: true,
    kolom: [{ label: 'Komoditas' }, { label: 'Lahan' }, { label: 'Tanam' }, { label: 'Luas', num: true }, { label: 'Status' }, { label: 'Produktivitas', num: true }, { label: 'Biaya', num: true }],
    baris: rows.map((m) => {
      const p = m.hasil_kg !== null ? tHa(m.hasil_kg, Math.min(m.luas_panen, m.luas_tanam_m2)) : null;
      return [html`<a href="/aplikasi/musim/${m.id}">${namaMusim(m)}</a>${m.varietas ? html`<br><span class="small muted">${m.varietas}</span>` : ''}`, m.lahan_nama, tglPendek(m.tanggal_tanam || m.tanggal_semai),
        `${angka(m.luas_tanam_m2, 0)} m²`, lencana(label(STATUS_MUSIM, m.status), WARNA_STATUS[m.status]), p !== null ? `${angka(p, 2, 2)} t/ha` : '–', m.biaya ? rupiah(m.biaya) : '–'];
    })
  }) : html`<p class="muted">Tidak ada musim tanam yang cocok dengan saringan.</p>`}
${paginasi(hal, Math.max(1, Math.ceil(total / per)), q)}`;
  }
  c.halaman({
    judul: 'Musim tanam', aktif: 'musim',
    remahRoti: [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Musim tanam' }],
    aksi: adaLahan ? html`<a class="btn" href="/aplikasi/musim/baru">${ikon('kalender')}Musim tanam baru</a>` : '',
    isi
  });
}

/** /aplikasi/musim/baru — pilih lahan dulu. */
function pilihLahan(c) {
  const lahan = c.db.all('SELECT id, nama, luas_m2, jenis_lahan FROM lahan WHERE pengguna_id = ? ORDER BY nama COLLATE NOCASE', c.pengguna.id);
  if (lahan.length === 1) return c.alihkan(`/aplikasi/lahan/${lahan[0].id}/musim/baru`);
  c.halaman({
    judul: 'Musim tanam baru', aktif: 'musim',
    remahRoti: [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Musim tanam', url: '/aplikasi/musim' }, { nama: 'Baru' }],
    isi: lahan.length
      ? html`<p>Pilih lahan tempat musim tanam ini:</p><div class="cards">${lahan.map((l) => html`<a class="card" href="/aplikasi/lahan/${l.id}/musim/baru"><h3>${l.nama}</h3><p>${luas(l.luas_m2)}</p></a>`)}</div>`
      : kosong('Belum ada lahan. Tambah lahan pertama Anda terlebih dahulu.', html`<a class="btn" href="/aplikasi/lahan/baru">${ikon('luas')}Tambah lahan pertama Anda</a>`)
  });
}

function baru(c) {
  const l = lahanMilik(c.db, c.params.id, c.pengguna.id);
  const remahRoti = [...remahLahan(l.id, l.nama), { nama: 'Musim tanam baru' }];
  const aksi = `/aplikasi/lahan/${l.id}/musim/baru`;
  const batal = `/aplikasi/lahan/${l.id}`;
  if (c.metode !== 'POST') {
    const qk = c.query.get('komoditas');
    const awal = { luas_tanam_m2: nilaiInput(l.luas_m2), luas_tanam_m2_satuan: 'm2', status: 'rencana', komoditas: qk && c.data.komoditas(qk) ? qk : '' };
    return c.halaman({ judul: 'Musim tanam baru', aktif: 'musim', remahRoti, pengantar: `Lahan: ${l.nama} (${luas(l.luas_m2)})`, isi: formMusim(c, { aksi, m: awal, g: {}, batal, tombol: 'Simpan musim tanam' }) });
  }
  const h = validasiMusim(c, l);
  if (!h.sah) return c.halaman({ status: 422, judul: 'Musim tanam baru', aktif: 'musim', remahRoti, isi: formMusim(c, { aksi, m: h.mentah, g: h.galat, batal, tombol: 'Simpan musim tanam' }) });
  const id = c.db.sisip('musim_tanam', { ...h.nilai, lahan_id: l.id });
  catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'buat', objek: 'musim_tanam', objekId: id, ip: c.ip });
  return c.alihkan(`/aplikasi/musim/${id}`, { t: 'ok', m: `Musim tanam ${h.nilai.komoditas_label} disimpan. Lihat rencana kebutuhan di bawah, lalu catat kegiatan.` });
}

// ------------------------------------------------------------------ detail

function bagianRencana(c, m, k) {
  if (!k) {
    return html`<p class="muted">Rencana kebutuhan otomatis tersedia untuk komoditas yang ada di <a href="/data/komoditas-budidaya/">basis data Serum78</a>. Untuk komoditas “${m.komoditas_label}”, gunakan <a href="/kalkulator/populasi-tanaman/">kalkulator populasi tanaman</a>.</p>`;
  }
  const r = rencanaKebutuhan(m, k, c.data.pupukPeta());
  if (!r || !r.popM2) return html`<p class="muted">Pola tanam komoditas ini belum bisa dihitung.</p>`;
  const tahunan = k.tipe_tanaman === 'tahunan' || r.popM2 < 0.2;
  const asalPola = { dipilih: 'pola yang dipilih', jarak: 'jarak tanam yang Anda tulis', acuan: 'pola acuan komoditas' }[r.sumberPola];
  const stat = html`<div class="stat-grid">
${kotakStat({ nilai: angka(r.titik, 0), satuan: r.satuanTitik, label: `titik tanam di ${angka(r.luas, 0)} m² (${angka(r.popM2, r.popM2 < 1 ? 3 : 2)}/m²)` })}
${r.bibit ? kotakStat({ nilai: fmtRentangJumlah(r.bibit), satuan: r.bahan, label: `${fmtRentang(r.isi)} per ${r.satuanTitik}` }) : ''}
${r.bibitSulam ? kotakStat({ nilai: fmtRentangJumlah(r.bibitSulam), satuan: r.bahan, label: `termasuk sulaman ${angka(r.sulam)}%`, warna: 'gold' }) : ''}
${r.benihKg ? kotakStat({ nilai: rentangTeks(r.benihKg), satuan: `kg ${r.satuanBenih}`, label: 'kebutuhan benih', warna: 'gold' }) : ''}
${r.hasilKg ? kotakStat({ nilai: rentangTeks(r.hasilKg.map((x) => x), 0), satuan: `kg ${r.hasilBentuk || ''}`, label: `potensi hasil (${fmtRentang(r.potensi)} t/ha)`, warna: 'soil' }) : ''}
</div>`;
  const barisPupuk = (list) => list.map((p) => [
    p.halaman ? html`<a href="${p.halaman}">${p.nama}</a>` : p.nama,
    `${fmtRentang(p.dosis)} ${p.satuan || ''}`,
    p.kg ? `${rentangTeks(p.kg)} kg` : '–',
    p.kg && !tahunan ? `${rentangTeks(p.kg.map((x) => (x * 1000) / r.luas))} g/m²` : (p.kgHa ? `${rentangTeks(p.kgHa)} kg/ha` : '–'),
    p.waktu || ''
  ]);
  const kolomPupuk = [{ label: 'Pupuk' }, { label: 'Dosis anjuran' }, { label: `Untuk ${angka(r.luas, 0)} m²`, num: true }, { label: tahunan ? 'Setara per ha' : 'Per m²', num: true }, { label: 'Waktu' }];
  const pupuk = r.anorganik.length || r.organik.length
    ? tabel({ kolom: kolomPupuk, baris: [...barisPupuk(r.anorganik), ...barisPupuk(r.organik), ...(r.kapur ? barisPupuk([r.kapur]) : [])], caption: 'Pupuk anjuran umum', kepalaBaris: true, responsif: true })
    : html`<p class="muted">Data anjuran pupuk untuk komoditas ini belum tersedia.</p>`;
  const hara = r.hara.length ? html`<p class="small"><strong>Hara dari pupuk anorganik:</strong></p><ul class="chips">${r.hara.map((x) => html`<li><span class="chip"><strong>${LABEL_HARA[x.hara] || x.hara}</strong> ${rentangTeks(x.kg)} kg</span></li>`)}</ul>` : '';
  const alternatif = r.alternatif.length ? html`<details class="faq"><summary>Alternatif pemupukan</summary>${r.alternatif.map((a) => html`<p><strong>${a.nama}</strong></p>${tabel({ kolom: kolomPupuk, baris: barisPupuk(a.anorganik), kepalaBaris: true, responsif: true })}`)}</details>` : '';
  const kalk = `/kalkulator/kebutuhan-tanam/?${new URLSearchParams({ k: k.slug, luas: String(Math.round(r.luas * 100) / 100), satuan: 'm2' })}`;
  return html`<p class="small muted">Dihitung dari ${asalPola}: <strong>${r.pola.nama}</strong>${r.pola.keterangan ? ` — ${r.pola.keterangan}` : ''}.</p>
${stat}${pupuk}${hara}${alternatif}
<p class="small muted">${r.sumberPupuk ? `Sumber anjuran: ${r.sumberPupuk}. ` : ''}Sesuaikan dengan hasil uji tanah dan rekomendasi penyuluh setempat.</p>
<div class="btn-row"><a class="btn btn-sm btn-secondary" href="${kalk}">${ikon('kalkulator')}Buka di kalkulator</a>${k.halaman ? html`<a class="btn btn-sm btn-ghost" href="${k.halaman}">Panduan budidaya ${k.nama}</a>` : ''}</div>`;
}

/** Nama OPT yang cocok persis dengan /data/opt.json ditautkan ke /opt/<kategori>/<slug>/. */
function namaOptTertaut(c, nama) {
  const o = c.data.optCari(nama);
  return o ? html`<a href="${o.url}">${nama}</a>` : nama;
}

function aksiBaris(jenis, id) {
  return html`<span class="actions"><a class="btn btn-sm btn-secondary" href="/aplikasi/${jenis}/${id}/ubah">Ubah</a><a class="btn btn-sm btn-ghost" href="/aplikasi/${jenis}/${id}/hapus">Hapus</a></span>`;
}

function bagianAnalisis(m, rk) {
  if (!rk.totalBiaya && !rk.jumlahPanen) return html`<p class="muted">Analisis usaha tani muncul setelah Anda mencatat biaya kegiatan dan hasil panen.</p>`;
  const stat = html`<div class="stat-grid">
${kotakStat({ nilai: rupiah(rk.totalBiaya), label: `total biaya${rk.biayaPerHa !== null ? ` · ${rupiah(rk.biayaPerHa)}/ha` : ''}`, warna: 'soil' })}
${rk.produktivitasTHa !== null ? kotakStat({ nilai: angka(rk.produktivitasTHa, 2, 2), satuan: 't/ha', label: `produktivitas (${angka(rk.produksiKg)} kg ÷ ${angka(rk.luasPanenM2, 0)} m² × 10)` }) : ''}
${rk.keuntungan !== null ? kotakStat({ nilai: rupiah(rk.keuntungan), label: rk.keuntungan >= 0 ? 'keuntungan' : 'kerugian', warna: rk.keuntungan >= 0 ? '' : 'soil' }) : ''}
${rk.rc !== null ? kotakStat({ nilai: angka(rk.rc, 2, 2), satuan: 'R/C', label: rk.rc > 1 ? 'menguntungkan (> 1)' : rk.rc === 1 ? 'impas' : 'merugi (< 1)', warna: 'gold' }) : ''}
</div>`;
  const rincian = [
    ['Total biaya', rupiah(rk.totalBiaya)],
    ['Total tenaga kerja', rk.totalHok !== null ? `${angka(rk.totalHok)} HOK${rk.hokPerHa !== null ? ` (${angka(rk.hokPerHa)} HOK/ha)` : ''}` : '–'],
    ['Produksi', rk.produksiKg !== null ? `${angka(rk.produksiKg)} kg` : '–'],
    ['Luas panen', rk.luasPanenM2 !== null ? `${angka(rk.luasPanenM2, 0)} m²` : '–'],
    ['Produktivitas', rk.produktivitasTHa !== null ? `${angka(rk.produktivitasTHa, 2, 2)} t/ha` : '–'],
    ['Setara GKG 14%', rk.gkg ? `${angka(rk.gkg.kg)} kg · ${angka(rk.gkg.tHa, 2, 2)} t/ha${rk.gkg.lengkap ? '' : ' (sebagian catatan belum berisi kadar air)'}` : '–'],
    ['Produktivitas ubinan', rk.ubinan ? `${angka(rk.ubinan.tHa, 2, 2)} t/ha${rk.ubinan.gkgTHa !== null ? ` · setara GKG ${angka(rk.ubinan.gkgTHa, 2, 2)} t/ha` : ''} (${rk.ubinan.n} ubinan)` : '–'],
    ['Penerimaan', rk.penerimaan !== null ? rupiah(rk.penerimaan) : '–'],
    ['Harga rata-rata', rk.hargaRata !== null ? `${rupiah(rk.hargaRata)}/kg` : '–'],
    ['Terjual', rk.terjualKg !== null ? `${angka(rk.terjualKg)} kg${rk.nilaiTerjual !== null ? ` (${rupiah(rk.nilaiTerjual)})` : ''}` : '–'],
    ['Keuntungan', rk.keuntungan !== null ? rupiah(rk.keuntungan) : '–'],
    ['R/C', rk.rc !== null ? angka(rk.rc, 2, 2) : '–'],
    ['BEP harga (biaya per kg)', rk.bepHarga !== null ? `${rupiah(rk.bepHarga)}/kg` : '–'],
    ['BEP produksi', rk.bepProduksi !== null ? `${angka(rk.bepProduksi)} kg` : '–']
  ];
  const perJenis = Object.entries(rk.biayaPerJenis).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  return html`${stat}
<div class="cols-2"><div>${tabel({ kolom: [{ label: 'Komponen' }, { label: 'Nilai', num: true }], baris: rincian, kepalaBaris: true, caption: 'Analisis usaha tani' })}</div>
<div>${perJenis.length ? tabel({ kolom: [{ label: 'Jenis kegiatan' }, { label: 'Biaya', num: true }, { label: 'Porsi', num: true }], baris: perJenis.map(([j, v]) => [label(JENIS_KEGIATAN, j), rupiah(v), `${angka((v / rk.totalBiaya) * 100, 1)}%`]), kepalaBaris: true, caption: 'Biaya per jenis kegiatan' }) : ''}</div></div>
${rk.catatanTanpaHarga ? html`<p class="small muted">${rk.catatanTanpaHarga} catatan panen belum berisi harga sehingga tidak dihitung dalam penerimaan.</p>` : ''}
<p class="small muted">Rumus: produktivitas = kg ÷ m² × 10; R/C = penerimaan ÷ biaya; BEP harga = biaya ÷ produksi; BEP produksi = biaya ÷ harga rata-rata. <a href="/budidaya/analisis-usaha-tani/">Penjelasan analisis usaha tani</a>.</p>`;
}

function detail(c) {
  const m = musimMilik(c.db, c.params.id, c.pengguna.id);
  const k = m.komoditas !== 'lainnya' ? c.data.komoditas(m.komoditas) : null;
  const kegiatan = c.db.all('SELECT * FROM kegiatan WHERE musim_id = ? ORDER BY tanggal, id', m.id);
  const opt = c.db.all('SELECT * FROM pengamatan_opt WHERE musim_id = ? ORDER BY tanggal, id', m.id);
  const panen = c.db.all('SELECT * FROM panen WHERE musim_id = ? ORDER BY tanggal, id', m.id);
  const rk = ringkasMusim(m, { kegiatan, panen });
  const perkiraan = perkiraanPanen(m, k);
  const pola = k ? cariPola(k, m.pola_tanam) : null;

  const info = faktaGrid([
    ['Lahan', html`<a href="/aplikasi/lahan/${m.lahan_id}">${m.lahan_nama}</a>`],
    ['Komoditas', k && k.halaman ? html`<a href="${k.halaman}">${m.komoditas_label}</a>` : m.komoditas_label],
    ['Varietas', m.varietas],
    ['Status', lencana(label(STATUS_MUSIM, m.status), WARNA_STATUS[m.status])],
    ['Luas tanam', luas(m.luas_tanam_m2)],
    ['Pola tanam', pola ? pola.nama : (m.pola_tanam === 'lainnya' ? 'Lainnya' : (k ? 'Pola acuan' : null))],
    ['Jarak tanam', m.jarak_tanam],
    ['Tanggal semai', m.tanggal_semai ? tglPendek(m.tanggal_semai) : null],
    ['Tanggal tanam', m.tanggal_tanam ? tglPendek(m.tanggal_tanam) : null],
    ['Rencana panen', m.tanggal_panen_rencana ? tglPendek(m.tanggal_panen_rencana) : (perkiraan ? `± ${tglPendek(perkiraan.dari)} – ${tglPendek(perkiraan.sampai)} (perkiraan)` : null)],
    ['Bibit ditanam', Number.isFinite(m.jumlah_bibit) ? angka(m.jumlah_bibit, 0) : null],
    ['Sumber benih', m.sumber_benih],
    ['Bagikan untuk riset', m.bagikan_riset ? 'Ya (anonim)' : 'Tidak']
  ]);

  const formStatus = html`<form method="post" action="/aplikasi/musim/${m.id}/status" class="form-status">${inputCsrf(c)}<label for="f-status-cepat" class="small">Ubah status</label>
<select id="f-status-cepat" name="status">${STATUS_MUSIM.map((s) => html`<option value="${s.nilai}"${s.nilai === m.status ? raw(' selected') : ''}>${s.label}</option>`)}</select>
<button type="submit" class="btn btn-sm btn-secondary">Simpan status</button></form>`;

  const tKegiatan = kegiatan.length ? tabel({
    responsif: true,
    kolom: [{ label: 'Tanggal' }, { label: 'Kegiatan' }, { label: 'Bahan / jumlah' }, { label: 'Biaya', num: true }, { label: 'HOK', num: true }, { label: '' }],
    baris: kegiatan.map((x) => [tglPendek(x.tanggal), html`${label(JENIS_KEGIATAN, x.jenis)}${x.uraian ? html`<br><span class="small muted">${potong(x.uraian, 80)}</span>` : ''}`,
      x.bahan || Number.isFinite(x.jumlah) ? `${x.bahan || ''}${Number.isFinite(x.jumlah) ? ` ${angka(x.jumlah)} ${x.satuan || ''}` : ''}`.trim() : '–',
      x.biaya_rp ? rupiah(x.biaya_rp) : '–', Number.isFinite(x.tenaga_kerja_hok) ? angka(x.tenaga_kerja_hok) : '–', aksiBaris('kegiatan', x.id)]),
    kaki: ['Jumlah', '', '', rupiah(rk.totalBiaya), rk.totalHok !== null ? angka(rk.totalHok) : '–', '']
  }) : html`<p class="muted">Belum ada kegiatan. Catat olah tanah, tanam, pemupukan, penyemprotan, dan biaya lainnya.</p>`;

  const realisasiHara = haraRealisasi(m, kegiatan, c.data.pupukDaftar());
  const tHara = realisasiHara.hara.length ? html`<p class="small"><strong>Hara dari pemupukan tercatat:</strong></p><ul class="chips">${realisasiHara.hara.map((x) => html`<li><span class="chip"><strong>${LABEL_HARA[x.hara] || x.hara}</strong> ${angka(x.kg)} kg${x.kgHa !== null ? ` · ${angka(x.kgHa)} kg/ha` : ''}</span></li>`)}</ul>` : '';

  const tOpt = opt.length ? tabel({
    responsif: true,
    kolom: [{ label: 'Tanggal' }, { label: 'OPT' }, { label: 'Intensitas', num: true }, { label: 'Luas serangan', num: true }, { label: 'Tindakan' }, { label: '' }],
    baris: opt.map((x) => [tglPendek(x.tanggal), html`${namaOptTertaut(c, x.nama_opt)}<br><span class="small muted">${label(JENIS_OPT, x.jenis_opt)}</span>`,
      Number.isFinite(x.intensitas_persen) ? `${angka(x.intensitas_persen, 1)}%` : '–', Number.isFinite(x.luas_serangan_m2) ? `${angka(x.luas_serangan_m2, 0)} m²` : '–', x.tindakan ? potong(x.tindakan, 80) : '–', aksiBaris('opt', x.id)])
  }) : html`<p class="muted">Belum ada pengamatan hama, penyakit, atau gulma.</p>`;

  const tPanen = panen.length ? tabel({
    responsif: true,
    kolom: [{ label: 'Tanggal' }, { label: 'Luas', num: true }, { label: 'Hasil', num: true }, { label: 't/ha', num: true }, { label: 'KA', num: true }, { label: 'Harga', num: true }, { label: '' }],
    baris: panen.map((x) => [tglPendek(x.tanggal), `${angka(x.luas_panen_m2, 0)} m²`, `${angka(x.hasil_kg)} kg ${x.bentuk_hasil}`, angka(tHa(x.hasil_kg, x.luas_panen_m2), 2, 2),
      Number.isFinite(x.kadar_air_persen) ? `${angka(x.kadar_air_persen, 1)}%` : '–', Number.isFinite(x.harga_per_kg) ? `${rupiah(x.harga_per_kg)}/kg` : '–', aksiBaris('panen', x.id)])
  }) : html`<p class="muted">Belum ada catatan panen.</p>`;

  const remahRoti = [...remahLahan(m.lahan_id, m.lahan_nama), { nama: namaMusim(m) }];
  c.halaman({
    judul: namaMusim(m), aktif: 'musim', remahRoti,
    aksi: html`<a class="btn btn-sm btn-secondary" href="/aplikasi/musim/${m.id}/ubah">Ubah</a><a class="btn btn-sm btn-ghost" href="/aplikasi/musim/${m.id}/hapus">Hapus</a>`,
    isi: html`${info}${formStatus}
${m.catatan ? html`<div class="box catatan-teks"><h2 class="h-kecil">Catatan</h2><p>${m.catatan}</p></div>` : ''}
<nav class="chips lompat" aria-label="Bagian halaman"><a class="chip" href="#rencana">Rencana</a><a class="chip" href="#kegiatan">Kegiatan</a><a class="chip" href="#opt">Hama & penyakit</a><a class="chip" href="#panen">Panen</a><a class="chip" href="#analisis">Analisis usaha tani</a></nav>
<section id="rencana" aria-labelledby="h-rencana"><h2 id="h-rencana">Rencana kebutuhan</h2>${bagianRencana(c, m, k)}</section>
<section id="kegiatan" aria-labelledby="h-kegiatan"><div class="section-title"><h2 id="h-kegiatan">Kegiatan & biaya</h2><a class="btn btn-sm" href="/aplikasi/musim/${m.id}/kegiatan/baru">${ikon('pupuk')}Catat kegiatan</a></div>${tKegiatan}${tHara}</section>
<section id="opt" aria-labelledby="h-opt"><div class="section-title"><h2 id="h-opt">Hama, penyakit & gulma</h2><a class="btn btn-sm" href="/aplikasi/musim/${m.id}/opt/baru">${ikon('hama')}Catat pengamatan</a></div>${tOpt}</section>
<section id="panen" aria-labelledby="h-panen"><div class="section-title"><h2 id="h-panen">Panen</h2><a class="btn btn-sm" href="/aplikasi/musim/${m.id}/panen/baru">${ikon('panen')}Catat panen</a></div>${tPanen}</section>
<section id="analisis" aria-labelledby="h-analisis"><h2 id="h-analisis">Analisis usaha tani</h2>${bagianAnalisis(m, rk)}</section>`
  });
}

function ubahStatus(c) {
  const m = musimMilik(c.db, c.params.id, c.pengguna.id);
  const h = validasi({ status: { tipe: 'enum', label: 'Status', wajib: true, pilihan: STATUS_MUSIM } }, c.body);
  if (!h.sah) return c.alihkan(`/aplikasi/musim/${m.id}`, { t: 'error', m: h.galat.status });
  perbaruiMilik(c.db, 'musim_tanam', m.id, c.pengguna.id, { status: h.nilai.status });
  catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'ubah-status', objek: 'musim_tanam', objekId: m.id, ip: c.ip });
  return c.alihkan(`/aplikasi/musim/${m.id}`, { t: 'ok', m: `Status musim diubah menjadi “${label(STATUS_MUSIM, h.nilai.status)}”.` });
}

function ubah(c) {
  const m = musimMilik(c.db, c.params.id, c.pengguna.id);
  const lahan = { luas_m2: m.lahan_luas_m2 };
  const remahRoti = [...remahLahan(m.lahan_id, m.lahan_nama), { nama: namaMusim(m), url: `/aplikasi/musim/${m.id}` }, { nama: 'Ubah' }];
  const aksi = `/aplikasi/musim/${m.id}/ubah`;
  const batal = `/aplikasi/musim/${m.id}`;
  if (c.metode !== 'POST') return c.halaman({ judul: 'Ubah musim tanam', aktif: 'musim', remahRoti, isi: formMusim(c, { aksi, m: nilaiForm(m), g: {}, batal, tombol: 'Simpan perubahan', lama: m }) });
  const h = validasiMusim(c, lahan, m);
  if (!h.sah) return c.halaman({ status: 422, judul: 'Ubah musim tanam', aktif: 'musim', remahRoti, isi: formMusim(c, { aksi, m: h.mentah, g: h.galat, batal, tombol: 'Simpan perubahan', lama: m }) });
  perbaruiMilik(c.db, 'musim_tanam', m.id, c.pengguna.id, h.nilai);
  catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'ubah', objek: 'musim_tanam', objekId: m.id, ip: c.ip });
  return c.alihkan(`/aplikasi/musim/${m.id}`, { t: 'ok', m: 'Perubahan musim tanam disimpan.' });
}

function hapus(c) {
  const m = musimMilik(c.db, c.params.id, c.pengguna.id);
  if (c.metode === 'POST') {
    hapusMilik(c.db, 'musim_tanam', m.id, c.pengguna.id);
    catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'hapus', objek: 'musim_tanam', objekId: m.id, ip: c.ip });
    return c.alihkan(`/aplikasi/lahan/${m.lahan_id}`, { t: 'ok', m: `Musim tanam ${namaMusim(m)} dihapus.` });
  }
  const n = c.db.get(`SELECT (SELECT COUNT(*) FROM kegiatan WHERE musim_id = ?) AS kegiatan, (SELECT COUNT(*) FROM pengamatan_opt WHERE musim_id = ?) AS opt,
    (SELECT COUNT(*) FROM panen WHERE musim_id = ?) AS panen`, m.id, m.id, m.id);
  c.halaman({
    judul: 'Hapus musim tanam', aktif: 'musim',
    remahRoti: [...remahLahan(m.lahan_id, m.lahan_nama), { nama: namaMusim(m), url: `/aplikasi/musim/${m.id}` }, { nama: 'Hapus' }],
    isi: html`<div class="callout danger"><p class="callout-title">${ikon('peringatan')}Hapus musim “${namaMusim(m)}”?</p>
<p>Ikut terhapus: <strong>${n.kegiatan}</strong> kegiatan, <strong>${n.opt}</strong> pengamatan OPT, dan <strong>${n.panen}</strong> catatan panen.</p></div>
${formulir(c, { aksi: `/aplikasi/musim/${m.id}/hapus`, tombol: 'Ya, hapus musim tanam', tombolKelas: 'btn btn-danger', batal: `/aplikasi/musim/${m.id}`, isi: html`` })}`
  });
}

export function daftarkan(r) {
  r.get('/aplikasi/musim', daftar);
  r.get('/aplikasi/musim/baru', pilihLahan);
  r.form('/aplikasi/lahan/:id/musim/baru', baru);
  r.get('/aplikasi/musim/:id', detail);
  r.post('/aplikasi/musim/:id/status', ubahStatus);
  r.form('/aplikasi/musim/:id/ubah', ubah);
  r.form('/aplikasi/musim/:id/hapus', hapus);
}
