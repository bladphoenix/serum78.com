// CRUD uji tanah + tafsir otomatis (kriteria-tanah.json).
import { html, angka, tglPendek, nilaiInput, hariIniWib } from '../lib/html.mjs';
import { validasi, tambahGalat } from '../lib/validasi.mjs';
import { catatAudit, PARAM_UJI } from '../lib/db.mjs';
import { lahanMilik, ujiMilik, hapusMilik, perbaruiMilik } from '../lib/milik.mjs';
import { METODE_UJI, TEKSTUR, label } from '../lib/opsi.mjs';
import { bidang, formulir, ringkasGalat, keteranganWajib, ikon, faktaGrid, tabel } from '../lib/tampilan.mjs';
import { tafsirUji } from '../lib/tafsir-tanah.mjs';
import { rentang } from '../../src/assets/js/agro.js';
import { kesuburanDariNilai, LABEL_STATUS, LABEL_KLASTER, PARAM_KESUBURAN } from '../lib/petani.mjs';

const WARNA_STATUS_KESUBURAN = { 'sangat-tinggi': 'badge-green', tinggi: 'badge-green', sedang: 'badge-gold', rendah: 'badge-red', 'sangat-rendah': 'badge-red' };

/** Baris "Status kesuburan (PPT 1995)": status + aturan + klaster bila lengkap, atau parameter yang kurang. */
function statusKesuburanUji(u, kriteria, aturan) {
  const label = 'Status kesuburan (PPT 1995)';
  const h = kesuburanDariNilai(u, kriteria, aturan);
  if (!h) return { label, kelas: null, teks: 'Perlu KTK, KB, P₂O₅ HCl 25%, K₂O HCl 25%, dan C-organik.' };
  if (h.status) {
    return {
      label,
      kelas: html`<span class="badge ${WARNA_STATUS_KESUBURAN[h.status]}">${LABEL_STATUS[h.status]}</span>`,
      teks: `${h.aturan ? `Aturan ${h.aturan.no}: ${h.aturan.teks}` : ''}${h.klaster ? ` · ${LABEL_KLASTER[h.klaster]}` : ''}`
    };
  }
  if (h.alasan === 'kurang') return { label, kelas: null, teks: `Belum lengkap — isi juga ${h.kurangLabel.join(', ')}.` };
  if (h.alasan === 'tanpa-aturan' || h.alasan === 'tanpa-kriteria') return { label, kelas: null, teks: 'Tabel aturan status kesuburan belum tersedia di server.' };
  return { label, kelas: null, teks: 'Kombinasi kelas ini tidak tercakup tabel aturan.' };
}

const LABEL_UJI = {
  ph_h2o: ['pH (H₂O)', ''], c_organik: ['C-organik', '%'], n_total: ['N-total', '%'], cn: ['Rasio C/N', ''],
  p2o5_hcl: ['P₂O₅ potensial (HCl 25%)', 'mg/100 g'], p2o5_bray: ['P₂O₅ tersedia (Bray-1)', 'ppm'], p2o5_olsen: ['P₂O₅ tersedia (Olsen)', 'ppm'],
  k2o_hcl: ['K₂O potensial (HCl 25%)', 'mg/100 g'], ktk: ['KTK', 'cmol(+)/kg'], k_dd: ['K dapat ditukar', 'cmol(+)/kg'],
  ca_dd: ['Ca dapat ditukar', 'cmol(+)/kg'], mg_dd: ['Mg dapat ditukar', 'cmol(+)/kg'], na_dd: ['Na dapat ditukar', 'cmol(+)/kg'],
  kb: ['Kejenuhan basa', '%'], kej_al: ['Kejenuhan aluminium', '%'], dhl: ['Salinitas (DHL)', 'dS/m']
};
const RENTANG_UJI = {
  ph_h2o: [0, 14], c_organik: [0, 100], n_total: [0, 20], cn: [0, 500], p2o5_hcl: [0, 5000], p2o5_bray: [0, 5000], p2o5_olsen: [0, 5000],
  k2o_hcl: [0, 5000], ktk: [0, 500], k_dd: [0, 500], ca_dd: [0, 500], mg_dd: [0, 500], na_dd: [0, 500], kb: [0, 200], kej_al: [0, 100], dhl: [0, 200]
};
const KELOMPOK = [
  ['Kemasaman & bahan organik', ['ph_h2o', 'c_organik', 'n_total', 'cn']],
  ['Fosfor & kalium', ['p2o5_hcl', 'p2o5_bray', 'p2o5_olsen', 'k2o_hcl']],
  ['Kation dapat ditukar & kejenuhan', ['ktk', 'k_dd', 'ca_dd', 'mg_dd', 'na_dd', 'kb', 'kej_al']],
  ['Salinitas', ['dhl']]
];

function labelParam(kriteria, id) {
  const p = kriteria && kriteria.parameter.find((x) => x.id === id);
  const [l, s] = LABEL_UJI[id];
  return { label: (p && p.label) || l, satuan: p ? p.satuan || '' : s, metode: p ? p.metode || '' : '' };
}

function skemaUji(kriteria) {
  const s = {
    tanggal: { tipe: 'tanggal', label: 'Tanggal pengambilan/uji', wajib: true },
    metode: { tipe: 'enum', label: 'Metode', wajib: true, pilihan: METODE_UJI },
    laboratorium: { tipe: 'teks', label: 'Laboratorium / pelaksana', maks: 120 }
  };
  for (const id of PARAM_UJI) {
    const [min, maks] = RENTANG_UJI[id];
    s[id] = { tipe: 'angka', label: labelParam(kriteria, id).label, min, maks };
  }
  s.tekstur = { tipe: 'enum', label: 'Kelas tekstur', pilihan: TEKSTUR };
  s.pasir = { tipe: 'angka', label: 'Pasir', min: 0, maks: 100 };
  s.debu = { tipe: 'angka', label: 'Debu', min: 0, maks: 100 };
  s.liat = { tipe: 'angka', label: 'Liat', min: 0, maks: 100 };
  s.catatan = { tipe: 'teks', label: 'Catatan', maks: 2000, multibaris: true };
  return s;
}

const besok = () => new Date(Date.now() + 86400000).toISOString().slice(0, 10);

function validasiUji(c) {
  const h = validasi(skemaUji(c.data.kriteria()), c.body);
  const n = h.nilai;
  if (n.tanggal && n.tanggal > besok()) tambahGalat(h, 'tanggal', 'Tanggal uji tidak boleh di masa depan.');
  const fraksi = ['pasir', 'debu', 'liat'].filter((k) => n[k] !== null && n[k] !== undefined);
  if (fraksi.length === 3 && Math.abs(n.pasir + n.debu + n.liat - 100) > 2) tambahGalat(h, 'liat', 'Jumlah pasir + debu + liat harus sekitar 100%.');
  const adaHasil = PARAM_UJI.some((k) => n[k] !== null && n[k] !== undefined) || fraksi.length > 0 || n.tekstur;
  const adaGalatParam = PARAM_UJI.some((k) => h.galat[k]) || ['pasir', 'debu', 'liat', 'tekstur'].some((k) => h.galat[k]);
  if (!adaHasil && !adaGalatParam) tambahGalat(h, 'ph_h2o', 'Isi minimal satu hasil pengukuran (mis. pH, C-organik, P, K, atau tekstur).');
  return h;
}

function formUji(c, { aksi, m, g, batal, tombol }) {
  const kriteria = c.data.kriteria();
  const kotakParam = (id) => {
    const lp = labelParam(kriteria, id);
    return bidang({ nama: id, tipe: 'angka', label: lp.label, satuan: lp.satuan || null, nilai: m[id], galat: g[id], hint: lp.metode || null });
  };
  return formulir(c, {
    aksi, tombol, batal,
    isi: html`${ringkasGalat(g)}${keteranganWajib()}
<fieldset><legend>Informasi uji</legend><div class="form-grid">
${bidang({ nama: 'tanggal', tipe: 'date', label: 'Tanggal pengambilan/uji', nilai: m.tanggal, galat: g.tanggal, wajib: true, attrs: { max: besok() } })}
${bidang({ nama: 'metode', tipe: 'select', label: 'Metode', pilihan: METODE_UJI, kosong: 'Pilih metode', nilai: m.metode, galat: g.metode, wajib: true })}
${bidang({ nama: 'laboratorium', label: 'Laboratorium / pelaksana', nilai: m.laboratorium, galat: g.laboratorium, maks: 120, hint: 'Mis. Lab Tanah BSIP Jawa Tengah, atau "PUTS oleh PPL".' })}
</div></fieldset>
<p class="small muted">Isi hanya parameter yang tercantum di lembar hasil. Untuk PUTS/PUTK yang hasilnya berupa kelas (rendah/sedang/tinggi), tulis di catatan. Lihat <a href="/tanah/membaca-hasil-uji-tanah/">cara membaca hasil uji tanah</a>.</p>
${KELOMPOK.map(([judul, ids]) => html`<fieldset><legend>${judul}</legend><div class="form-grid">${ids.map(kotakParam)}</div></fieldset>`)}
<fieldset><legend>Tekstur</legend><div class="form-grid">
${bidang({ nama: 'tekstur', tipe: 'select', label: 'Kelas tekstur', pilihan: TEKSTUR, kosong: '— Tidak diisi / hitung dari fraksi —', nilai: m.tekstur, galat: g.tekstur })}
${bidang({ nama: 'pasir', tipe: 'angka', label: 'Pasir', satuan: '%', nilai: m.pasir, galat: g.pasir })}
${bidang({ nama: 'debu', tipe: 'angka', label: 'Debu', satuan: '%', nilai: m.debu, galat: g.debu })}
${bidang({ nama: 'liat', tipe: 'angka', label: 'Liat', satuan: '%', nilai: m.liat, galat: g.liat, hint: 'Bila ketiga fraksi diisi, kelas tekstur USDA dihitung otomatis.' })}
</div></fieldset>
<fieldset><legend>Catatan</legend>
${bidang({ nama: 'catatan', tipe: 'textarea', label: 'Catatan', nilai: m.catatan, galat: g.catatan, maks: 2000, lebar: true, hint: 'Kedalaman contoh, jumlah titik, hasil PUTS/PUTK, rekomendasi lab, dsb.' })}
</fieldset>`
  });
}

function nilaiForm(u) {
  const m = { ...u };
  for (const k of [...PARAM_UJI, 'pasir', 'debu', 'liat']) m[k] = nilaiInput(u[k]);
  return m;
}

const remahLahan = (l) => [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Lahan', url: '/aplikasi/lahan' }, { nama: l.nama, url: `/aplikasi/lahan/${l.id}` }];

function baru(c) {
  const l = lahanMilik(c.db, c.params.id, c.pengguna.id);
  const remahRoti = [...remahLahan(l), { nama: 'Uji tanah baru' }];
  const aksi = `/aplikasi/lahan/${l.id}/uji-tanah/baru`;
  const batal = `/aplikasi/lahan/${l.id}`;
  if (c.metode !== 'POST') {
    return c.halaman({ judul: 'Uji tanah baru', aktif: 'lahan', remahRoti, pengantar: `Lahan: ${l.nama}`, isi: formUji(c, { aksi, m: { tanggal: hariIniWib() }, g: {}, batal, tombol: 'Simpan uji tanah' }) });
  }
  const h = validasiUji(c);
  if (!h.sah) return c.halaman({ status: 422, judul: 'Uji tanah baru', aktif: 'lahan', remahRoti, isi: formUji(c, { aksi, m: h.mentah, g: h.galat, batal, tombol: 'Simpan uji tanah' }) });
  const id = c.db.sisip('uji_tanah', { ...h.nilai, lahan_id: l.id });
  catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'buat', objek: 'uji_tanah', objekId: id, ip: c.ip });
  return c.alihkan(`/aplikasi/uji-tanah/${id}`, { t: 'ok', m: 'Hasil uji tanah disimpan. Berikut tafsirnya.' });
}

function perbandinganKomoditas(c, u) {
  const musim = c.db.all(`SELECT DISTINCT komoditas FROM musim_tanam WHERE lahan_id = ? AND komoditas <> 'lainnya'
    ORDER BY CASE status WHEN 'berjalan' THEN 0 WHEN 'rencana' THEN 1 ELSE 2 END LIMIT 3`, u.lahan_id);
  const out = [];
  for (const m of musim) {
    const k = c.data.komoditas(m.komoditas);
    const ph = k && rentang(k.syarat_tumbuh && k.syarat_tumbuh.ph);
    if (!ph || !Number.isFinite(u.ph_h2o)) continue;
    const posisi = u.ph_h2o < ph[0] ? 'di bawah' : u.ph_h2o > ph[1] ? 'di atas' : 'sesuai dengan';
    out.push(html`<li>pH ${angka(u.ph_h2o, 6, 1)} <strong>${posisi}</strong> kisaran pH ${k.halaman ? html`<a href="${k.halaman}">${k.nama}</a>` : k.nama} (${angka(ph[0], 1, 1)}–${angka(ph[1], 1, 1)}).</li>`);
  }
  return out.length ? html`<h2 class="h-kecil">Dibandingkan dengan komoditas di lahan ini</h2><ul>${out}</ul>` : html``;
}

function detail(c) {
  const u = ujiMilik(c.db, c.params.id, c.pengguna.id);
  const kriteria = c.data.kriteria();
  const t = tafsirUji(u, kriteria);
  const remahRoti = [...remahLahan({ id: u.lahan_id, nama: u.lahan_nama }), { nama: `Uji tanah ${tglPendek(u.tanggal)}` }];
  const sk = statusKesuburanUji(u, kriteria, c.data.aturanKesuburan());
  const tabelTafsir = t.baris.length
    ? tabel({
      responsif: true,
      kolom: [{ label: 'Parameter' }, { label: 'Nilai', num: true }, { label: 'Kelas' }, { label: 'Rentang kelas' }],
      kepalaBaris: true,
      baris: t.baris.map((b) => [
        html`${b.label}${b.metode ? html`<br><span class="small muted">${b.metode}</span>` : ''}`,
        // Nilai ditampilkan apa adanya (maks 6 desimal, tanpa nol ekor): pembulatan bisa melewati batas kelas di sebelahnya.
        html`${angka(b.nilai, 6)}${b.satuan ? html` <span class="small muted">${b.satuan}</span>` : ''}${b.dihitung ? html`<br><span class="small muted">dihitung</span>` : ''}`,
        b.kelas ? html`<span class="badge ${b.warna}">${b.kelas}</span>` : html`<span class="muted">—</span>`,
        b.rentang || '–'
      ]),
      kaki: [html`<strong>${sk.label}</strong>`, '', sk.kelas || html`<span class="muted">—</span>`, sk.teks]
    })
    : html`<p class="muted">Tidak ada parameter kimia yang diisi.</p>`;
  const adaParamKesuburan = PARAM_KESUBURAN.some((k) => Number.isFinite(u[k]));
  const tekstur = t.tekstur.tercatat || t.tekstur.dihitung
    ? faktaGrid([
      ['Kelas tekstur (tercatat)', t.tekstur.tercatat ? label(TEKSTUR, t.tekstur.tercatat) : null],
      ['Kelas tekstur USDA (dihitung)', t.tekstur.dihitung ? label(TEKSTUR, t.tekstur.dihitung) : null],
      ['Pasir / debu / liat', [u.pasir, u.debu, u.liat].every(Number.isFinite) ? `${angka(u.pasir, 1)} / ${angka(u.debu, 1)} / ${angka(u.liat, 1)} %` : null]
    ]) : html``;
  const saran = t.saran.length
    ? html`<ul class="saran-daftar">${t.saran.map((s) => html`<li>${s.teks}${s.tautan.length ? html` <span class="saran-tautan">${s.tautan.map((x, i) => html`${i ? ' · ' : ''}<a href="${x.url}">${x.teks}</a>`)}</span>` : ''}</li>`)}</ul>`
    : html`<p>Tidak ada nilai yang tergolong rendah atau bermasalah. Tetap lakukan pemupukan berimbang sesuai kebutuhan tanaman.</p>`;
  c.halaman({
    judul: `Uji tanah ${tglPendek(u.tanggal)}`, aktif: 'lahan', remahRoti,
    aksi: html`<a class="btn btn-sm btn-secondary" href="/aplikasi/uji-tanah/${u.id}/ubah">Ubah</a><a class="btn btn-sm btn-ghost" href="/aplikasi/uji-tanah/${u.id}/hapus">Hapus</a>`,
    isi: html`${faktaGrid([['Lahan', html`<a href="/aplikasi/lahan/${u.lahan_id}">${u.lahan_nama}</a>`], ['Tanggal', tglPendek(u.tanggal)], ['Metode', label(METODE_UJI, u.metode)], ['Laboratorium', u.laboratorium]])}
<section aria-labelledby="h-tafsir"><h2 id="h-tafsir">Tafsir hasil</h2>${tabelTafsir}${tekstur}
<p class="small muted">Kriteria: ${kriteria ? kriteria.sumber || kriteria.judul : 'data kriteria belum tersedia'}. Celah antara dua kelas pada tabel dibagi di batas bawah kelas berikutnya: nilai yang belum mencapai batas bawah itu tetap di kelas bawah, mis. KTK 24,49 masih Sedang (17–24), sedangkan 24,5 sudah Tinggi (25–40).${adaParamKesuburan ? html` Status kesuburan memakai tabel kombinasi Pusat Penelitian Tanah (1995) — lihat <a href="/kalkulator/status-kesuburan-tanah/">kalkulator status kesuburan tanah</a>.` : ''}</p></section>
<section aria-labelledby="h-saran"><h2 id="h-saran">Saran singkat</h2>${saran}${perbandinganKomoditas(c, u)}
<div class="callout note"><p>Saran ini bersifat umum. Takaran pupuk dan kapur yang tepat sebaiknya mengikuti <a href="/pupuk/rekomendasi-pupuk-spesifik-lokasi/">rekomendasi pupuk spesifik lokasi</a> atau penyuluh setempat. Hitung kebutuhan dengan <a href="/kalkulator/dosis-pupuk/">kalkulator dosis pupuk</a>.</p></div></section>
${u.catatan ? html`<div class="box catatan-teks"><h2 class="h-kecil">Catatan</h2><p>${u.catatan}</p></div>` : ''}`
  });
}

function ubah(c) {
  const u = ujiMilik(c.db, c.params.id, c.pengguna.id);
  const remahRoti = [...remahLahan({ id: u.lahan_id, nama: u.lahan_nama }), { nama: `Uji tanah ${tglPendek(u.tanggal)}`, url: `/aplikasi/uji-tanah/${u.id}` }, { nama: 'Ubah' }];
  const aksi = `/aplikasi/uji-tanah/${u.id}/ubah`;
  const batal = `/aplikasi/uji-tanah/${u.id}`;
  if (c.metode !== 'POST') return c.halaman({ judul: 'Ubah uji tanah', aktif: 'lahan', remahRoti, isi: formUji(c, { aksi, m: nilaiForm(u), g: {}, batal, tombol: 'Simpan perubahan' }) });
  const h = validasiUji(c);
  if (!h.sah) return c.halaman({ status: 422, judul: 'Ubah uji tanah', aktif: 'lahan', remahRoti, isi: formUji(c, { aksi, m: h.mentah, g: h.galat, batal, tombol: 'Simpan perubahan' }) });
  perbaruiMilik(c.db, 'uji_tanah', u.id, c.pengguna.id, h.nilai);
  catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'ubah', objek: 'uji_tanah', objekId: u.id, ip: c.ip });
  return c.alihkan(`/aplikasi/uji-tanah/${u.id}`, { t: 'ok', m: 'Perubahan uji tanah disimpan.' });
}

function hapus(c) {
  const u = ujiMilik(c.db, c.params.id, c.pengguna.id);
  if (c.metode === 'POST') {
    hapusMilik(c.db, 'uji_tanah', u.id, c.pengguna.id);
    catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'hapus', objek: 'uji_tanah', objekId: u.id, ip: c.ip });
    return c.alihkan(`/aplikasi/lahan/${u.lahan_id}`, { t: 'ok', m: 'Uji tanah dihapus.' });
  }
  c.halaman({
    judul: 'Hapus uji tanah', aktif: 'lahan',
    remahRoti: [...remahLahan({ id: u.lahan_id, nama: u.lahan_nama }), { nama: `Uji tanah ${tglPendek(u.tanggal)}`, url: `/aplikasi/uji-tanah/${u.id}` }, { nama: 'Hapus' }],
    isi: html`<div class="callout danger"><p class="callout-title">${ikon('peringatan')}Hapus hasil uji tanah ${tglPendek(u.tanggal)}?</p><p>Data uji tanah lahan “${u.lahan_nama}” ini akan dihapus permanen.</p></div>
${formulir(c, { aksi: `/aplikasi/uji-tanah/${u.id}/hapus`, tombol: 'Ya, hapus', tombolKelas: 'btn btn-danger', batal: `/aplikasi/uji-tanah/${u.id}`, isi: html`` })}`
  });
}

export function daftarkan(r) {
  r.form('/aplikasi/lahan/:id/uji-tanah/baru', baru);
  r.get('/aplikasi/uji-tanah/:id', detail);
  r.form('/aplikasi/uji-tanah/:id/ubah', ubah);
  r.form('/aplikasi/uji-tanah/:id/hapus', hapus);
}
