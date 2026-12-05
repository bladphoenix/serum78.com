// CRUD catatan musim: kegiatan, pengamatan OPT, panen.
import { html, angka, tglPendek, nilaiInput, nilaiInputRupiah, hariIniWib } from '../lib/html.mjs';
import { validasi, tambahGalat } from '../lib/validasi.mjs';
import { catatAudit } from '../lib/db.mjs';
import { musimMilik, anakMilik, hapusMilik, perbaruiMilik } from '../lib/milik.mjs';
import { JENIS_KEGIATAN, JENIS_OPT, BENTUK_HASIL, SATUAN_KEGIATAN, label } from '../lib/opsi.mjs';
import { bidang, formulir, ringkasGalat, keteranganWajib, ikon } from '../lib/tampilan.mjs';

const hariIni = hariIniWib;
const namaMusim = (m) => `${m.komoditas_label || m.musim_komoditas}${(m.musim || m.musim_nama) ? ' · ' + (m.musim || m.musim_nama) : ''}`;

// ------------------------------------------------------------------ definisi tiap jenis catatan

const JENIS = {
  kegiatan: {
    tabel: 'kegiatan', objek: 'kegiatan', judulBaru: 'Catat kegiatan', judulUbah: 'Ubah kegiatan', judulHapus: 'Hapus kegiatan', jangkar: 'kegiatan',
    skema: () => ({
      tanggal: { tipe: 'tanggal', label: 'Tanggal', wajib: true },
      jenis: { tipe: 'enum', label: 'Jenis kegiatan', wajib: true, pilihan: JENIS_KEGIATAN },
      uraian: { tipe: 'teks', label: 'Uraian', maks: 200 },
      bahan: { tipe: 'teks', label: 'Bahan / alat', maks: 120 },
      jumlah: { tipe: 'angka', label: 'Jumlah bahan', min: 0, maks: 1e9 },
      satuan: { tipe: 'teks', label: 'Satuan', maks: 20 },
      biaya_rp: { tipe: 'angka', label: 'Biaya', min: 0, maks: 1e12 },
      tenaga_kerja_hok: { tipe: 'angka', label: 'Tenaga kerja', min: 0, maks: 100000 },
      catatan: { tipe: 'teks', label: 'Catatan', maks: 1000, multibaris: true }
    }),
    periksa: (h) => {
      if (h.nilai.biaya_rp === null || h.nilai.biaya_rp === undefined) h.nilai.biaya_rp = 0;
      if (h.nilai.jumlah !== null && h.nilai.jumlah !== undefined && !h.nilai.satuan) tambahGalat(h, 'satuan', 'Isi satuan untuk jumlah bahan (mis. kg, liter).');
    },
    form: (c, m, g, musim) => {
      const saranBahan = [...c.data.pupukDaftar().map((p) => p.nama), 'Benih', 'Pestisida', 'Herbisida', 'Traktor (sewa)', 'Pompa air', 'Upah tenaga kerja'];
      return html`<div class="form-grid">
${bidang({ nama: 'tanggal', tipe: 'date', label: 'Tanggal', nilai: m.tanggal, galat: g.tanggal, wajib: true })}
${bidang({ nama: 'jenis', tipe: 'select', label: 'Jenis kegiatan', pilihan: JENIS_KEGIATAN, kosong: 'Pilih jenis', nilai: m.jenis, galat: g.jenis, wajib: true })}
${bidang({ nama: 'uraian', label: 'Uraian', nilai: m.uraian, galat: g.uraian, maks: 200, lebar: true, hint: 'Mis. pemupukan I 7 HST, semprot wereng, bajak singkal.' })}
${bidang({ nama: 'bahan', label: 'Bahan / alat', nilai: m.bahan, galat: g.bahan, maks: 120, daftarSaran: saranBahan, hint: 'Untuk pemupukan, pilih nama pupuk dari daftar agar hara yang diberikan ikut dihitung.' })}
${bidang({ nama: 'jumlah', tipe: 'angka', label: 'Jumlah bahan', nilai: m.jumlah, galat: g.jumlah })}
${bidang({ nama: 'satuan', label: 'Satuan', nilai: m.satuan, galat: g.satuan, maks: 20, daftarSaran: SATUAN_KEGIATAN, hint: 'kg, liter, karung, …' })}
${bidang({ nama: 'biaya_rp', tipe: 'angka', label: 'Biaya', satuan: 'Rp', nilai: m.biaya_rp, galat: g.biaya_rp, hint: 'Total biaya kegiatan ini (bahan + upah + sewa).' })}
${bidang({ nama: 'tenaga_kerja_hok', tipe: 'angka', label: 'Tenaga kerja', satuan: 'HOK', nilai: m.tenaga_kerja_hok, galat: g.tenaga_kerja_hok, hint: '1 HOK = 1 orang bekerja 1 hari (±7–8 jam).' })}
${bidang({ nama: 'catatan', tipe: 'textarea', label: 'Catatan', nilai: m.catatan, galat: g.catatan, maks: 1000, lebar: true })}
</div>`;
    },
    keForm: (r) => ({ ...r, jumlah: nilaiInput(r.jumlah), biaya_rp: nilaiInputRupiah(r.biaya_rp), tenaga_kerja_hok: nilaiInput(r.tenaga_kerja_hok) }),
    awal: (musim) => ({ tanggal: hariIni(), biaya_rp: '' }),
    ringkas: (r) => `${label(JENIS_KEGIATAN, r.jenis)} ${tglPendek(r.tanggal)}`
  },

  opt: {
    tabel: 'pengamatan_opt', objek: 'pengamatan_opt', judulBaru: 'Catat pengamatan OPT', judulUbah: 'Ubah pengamatan OPT', judulHapus: 'Hapus pengamatan OPT', jangkar: 'opt',
    skema: (musim) => ({
      tanggal: { tipe: 'tanggal', label: 'Tanggal', wajib: true },
      jenis_opt: { tipe: 'enum', label: 'Jenis OPT', wajib: true, pilihan: JENIS_OPT },
      nama_opt: { tipe: 'teks', label: 'Nama hama/penyakit/gulma', wajib: true, maks: 120 },
      intensitas_persen: { tipe: 'angka', label: 'Intensitas serangan', min: 0, maks: 100 },
      luas_serangan_m2: { tipe: 'angka', label: 'Luas serangan', min: 0, maks: musim ? musim.luas_tanam_m2 * 1.005 : 1e9 },
      tindakan: { tipe: 'teks', label: 'Tindakan pengendalian', maks: 300 },
      catatan: { tipe: 'teks', label: 'Catatan', maks: 1000, multibaris: true }
    }),
    periksa: () => {},
    form: (c, m, g, musim) => {
      const slug = musim && musim.komoditas !== 'lainnya' ? musim.komoditas : null;
      const k = slug ? c.data.komoditas(slug) : null;
      // Saran dari /data/opt.json: OPT yang tanaman inangnya memuat komoditas musim ini (bila tidak ada → semua).
      // Tiap saran membawa kategori → aplikasi.js mengisi jenis OPT otomatis bila nama cocok persis.
      const { daftar: optSitus, tersaring } = c.data.optUntukKomoditas(slug);
      let saran;
      let hint;
      if (optSitus.length) {
        saran = optSitus.map((o) => ({ nilai: o.nama, kategori: o.kategori }));
        hint = tersaring && k
          ? html`${optSitus.length} OPT ${k.nama} tersedia di daftar saran; jenis OPT terisi otomatis. <a href="/opt/tanaman/${slug}/" target="_blank" rel="noopener">Kenali gejalanya</a>.`
          : html`Daftar saran berisi OPT dari <a href="/opt/" target="_blank" rel="noopener">basis data OPT</a>; jenis OPT terisi otomatis.`;
      } else {
        saran = k && k.opt_utama ? [...(k.opt_utama.hama || []), ...(k.opt_utama.penyakit || [])] : [];
        hint = saran.length ? `OPT utama ${k.nama} tersedia di daftar saran.` : 'Mis. wereng batang cokelat, blas, teki.';
      }
      return html`<div class="form-grid">
${bidang({ nama: 'tanggal', tipe: 'date', label: 'Tanggal', nilai: m.tanggal, galat: g.tanggal, wajib: true })}
${bidang({ nama: 'jenis_opt', tipe: 'select', label: 'Jenis OPT', pilihan: JENIS_OPT, kosong: 'Pilih jenis', nilai: m.jenis_opt, galat: g.jenis_opt, wajib: true })}
${bidang({ nama: 'nama_opt', label: 'Nama hama/penyakit/gulma', nilai: m.nama_opt, galat: g.nama_opt, wajib: true, maks: 120, daftarSaran: saran, hint, attrs: { 'data-opt-otomatis': 'jenis_opt', autocomplete: 'off' } })}
${bidang({ nama: 'intensitas_persen', tipe: 'angka', label: 'Intensitas serangan', satuan: '%', nilai: m.intensitas_persen, galat: g.intensitas_persen, hint: 'Persentase tanaman/daun terserang (0–100).' })}
${bidang({ nama: 'luas_serangan_m2', tipe: 'angka', label: 'Luas serangan', satuan: 'm²', nilai: m.luas_serangan_m2, galat: g.luas_serangan_m2, hint: musim ? `Luas tanam ${angka(musim.luas_tanam_m2, 0)} m².` : '' })}
${bidang({ nama: 'tindakan', label: 'Tindakan pengendalian', nilai: m.tindakan, galat: g.tindakan, maks: 300, lebar: true, hint: html`Lihat <a href="/budidaya/pengendalian-hama-terpadu/">pengendalian hama terpadu</a>.` })}
${bidang({ nama: 'catatan', tipe: 'textarea', label: 'Catatan', nilai: m.catatan, galat: g.catatan, maks: 1000, lebar: true })}
</div>`;
    },
    keForm: (r) => ({ ...r, intensitas_persen: nilaiInput(r.intensitas_persen), luas_serangan_m2: nilaiInput(r.luas_serangan_m2) }),
    awal: () => ({ tanggal: hariIni() }),
    ringkas: (r) => `${r.nama_opt} ${tglPendek(r.tanggal)}`
  },

  panen: {
    tabel: 'panen', objek: 'panen', judulBaru: 'Catat panen', judulUbah: 'Ubah catatan panen', judulHapus: 'Hapus catatan panen', jangkar: 'panen',
    skema: (musim) => ({
      tanggal: { tipe: 'tanggal', label: 'Tanggal panen', wajib: true },
      luas_panen_m2: { tipe: 'luas', label: 'Luas panen', wajib: true, lebihDari: 0, maks: 1e9 },
      hasil_kg: { tipe: 'angka', label: 'Hasil', wajib: true, min: 0, maks: 1e9 },
      bentuk_hasil: { tipe: 'enum', label: 'Bentuk hasil', wajib: true, pilihan: BENTUK_HASIL },
      kadar_air_persen: { tipe: 'angka', label: 'Kadar air', min: 0, kurangDari: 100 },
      ubinan_luas_m2: { tipe: 'angka', label: 'Luas ubinan', lebihDari: 0, maks: 10000 },
      ubinan_kg: { tipe: 'angka', label: 'Bobot ubinan', min: 0, maks: 100000 },
      harga_per_kg: { tipe: 'angka', label: 'Harga jual', min: 0, maks: 1e9 },
      terjual_kg: { tipe: 'angka', label: 'Jumlah terjual', min: 0, maks: 1e9 },
      pembeli: { tipe: 'teks', label: 'Pembeli', maks: 120 },
      catatan: { tipe: 'teks', label: 'Catatan', maks: 1000, multibaris: true }
    }),
    periksa: (h, musim) => {
      const n = h.nilai;
      if (musim && n.luas_panen_m2 && n.luas_panen_m2 > musim.luas_tanam_m2 * 1.005) tambahGalat(h, 'luas_panen_m2', `Luas panen tidak boleh melebihi luas tanam (${angka(musim.luas_tanam_m2, 0)} m²).`);
      const adaLuas = n.ubinan_luas_m2 !== null && n.ubinan_luas_m2 !== undefined;
      const adaKg = n.ubinan_kg !== null && n.ubinan_kg !== undefined;
      if (adaLuas !== adaKg && !h.galat.ubinan_luas_m2 && !h.galat.ubinan_kg) tambahGalat(h, adaLuas ? 'ubinan_kg' : 'ubinan_luas_m2', 'Isi luas dan bobot ubinan sekaligus (atau kosongkan keduanya).');
      if (Number.isFinite(n.terjual_kg) && Number.isFinite(n.hasil_kg) && n.terjual_kg > n.hasil_kg) tambahGalat(h, 'terjual_kg', 'Jumlah terjual tidak boleh melebihi hasil panen.');
      if (n.tanggal && n.tanggal > new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)) tambahGalat(h, 'tanggal', 'Tanggal panen tidak boleh di masa depan.');
    },
    form: (c, m, g, musim) => {
      const k = musim && musim.komoditas !== 'lainnya' ? c.data.komoditas(musim.komoditas) : null;
      return html`<div class="form-grid" data-form-panen>
${bidang({ nama: 'tanggal', tipe: 'date', label: 'Tanggal panen', nilai: m.tanggal, galat: g.tanggal, wajib: true })}
${bidang({ nama: 'luas_panen_m2', tipe: 'luas', label: 'Luas panen', nilai: m.luas_panen_m2, nilaiSatuan: m.luas_panen_m2_satuan, satuanLuas: c.data.satuanLuas(), galat: g.luas_panen_m2, wajib: true, hint: musim ? `Luas tanam ${angka(musim.luas_tanam_m2, 0)} m². Untuk panen berkali-kali (mis. cabai), isi luas petak yang dipanen.` : '' })}
${bidang({ nama: 'hasil_kg', tipe: 'angka', label: 'Hasil', satuan: 'kg', nilai: m.hasil_kg, galat: g.hasil_kg, wajib: true })}
${bidang({ nama: 'bentuk_hasil', tipe: 'select', label: 'Bentuk hasil', pilihan: BENTUK_HASIL, kosong: 'Pilih bentuk', nilai: m.bentuk_hasil, galat: g.bentuk_hasil, wajib: true, hint: k && k.hasil && k.hasil.bentuk ? `Acuan ${k.nama}: ${k.hasil.bentuk}.` : '' })}
${bidang({ nama: 'kadar_air_persen', tipe: 'angka', label: 'Kadar air saat timbang', satuan: '%', nilai: m.kadar_air_persen, galat: g.kadar_air_persen, hint: 'Untuk GKP, isi agar setara GKG 14% bisa dihitung.' })}
${bidang({ nama: 'ubinan_luas_m2', tipe: 'angka', label: 'Luas ubinan', satuan: 'm²', nilai: m.ubinan_luas_m2, galat: g.ubinan_luas_m2, hint: html`Ubinan padi 2,5 × 2,5 m = 6,25 m². <a href="/riset/ubinan/">Cara ubinan</a>.` })}
${bidang({ nama: 'ubinan_kg', tipe: 'angka', label: 'Bobot ubinan', satuan: 'kg', nilai: m.ubinan_kg, galat: g.ubinan_kg })}
${bidang({ nama: 'harga_per_kg', tipe: 'angka', label: 'Harga jual', satuan: 'Rp/kg', nilai: m.harga_per_kg, galat: g.harga_per_kg })}
${bidang({ nama: 'terjual_kg', tipe: 'angka', label: 'Jumlah terjual', satuan: 'kg', nilai: m.terjual_kg, galat: g.terjual_kg })}
${bidang({ nama: 'pembeli', label: 'Pembeli', nilai: m.pembeli, galat: g.pembeli, maks: 120, hint: 'Mis. penebas, tengkulak, koperasi, Bulog.' })}
${bidang({ nama: 'catatan', tipe: 'textarea', label: 'Catatan', nilai: m.catatan, galat: g.catatan, maks: 1000, lebar: true })}
<div class="span-all pratinjau-panen" data-pratinjau-panen aria-live="polite" hidden></div>
</div>`;
    },
    keForm: (r) => ({
      ...r, luas_panen_m2: nilaiInput(r.luas_panen_m2), luas_panen_m2_satuan: 'm2', hasil_kg: nilaiInput(r.hasil_kg), kadar_air_persen: nilaiInput(r.kadar_air_persen),
      ubinan_luas_m2: nilaiInput(r.ubinan_luas_m2), ubinan_kg: nilaiInput(r.ubinan_kg), harga_per_kg: nilaiInputRupiah(r.harga_per_kg), terjual_kg: nilaiInput(r.terjual_kg)
    }),
    awal: (musim, c) => {
      const k = musim.komoditas !== 'lainnya' ? c.data.komoditas(musim.komoditas) : null;
      const bentuk = k && k.hasil && BENTUK_HASIL.some((b) => b.nilai === k.hasil.bentuk) ? k.hasil.bentuk : '';
      return { tanggal: hariIni(), luas_panen_m2: nilaiInput(musim.luas_tanam_m2), luas_panen_m2_satuan: 'm2', bentuk_hasil: bentuk };
    },
    ringkas: (r) => `Panen ${tglPendek(r.tanggal)} (${angka(r.hasil_kg)} kg)`
  }
};

// ------------------------------------------------------------------ penangan umum

function remahMusim(m) {
  return [
    { nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Lahan', url: '/aplikasi/lahan' },
    { nama: m.lahan_nama, url: `/aplikasi/lahan/${m.lahan_id}` }, { nama: namaMusim(m), url: `/aplikasi/musim/${m.id}` }
  ];
}

function bungkusForm(c, def, { aksi, m, g, musim, batal, tombol, lagi = false }) {
  return formulir(c, {
    aksi, tombol, batal,
    tambahan: lagi ? html`<button type="submit" name="lagi" value="1" class="btn btn-secondary">Simpan &amp; catat lagi</button>` : '',
    isi: html`${ringkasGalat(g)}${keteranganWajib()}${def.form(c, m, g, musim)}`
  });
}

function buatBaru(jenis) {
  const def = JENIS[jenis];
  return (c) => {
    const musim = musimMilik(c.db, c.params.id, c.pengguna.id);
    const remahRoti = [...remahMusim(musim), { nama: def.judulBaru }];
    const aksi = `/aplikasi/musim/${musim.id}/${jenis}/baru`;
    const batal = `/aplikasi/musim/${musim.id}#${def.jangkar}`;
    if (c.metode !== 'POST') {
      return c.halaman({ judul: def.judulBaru, aktif: 'musim', remahRoti, pengantar: namaMusim(musim), isi: bungkusForm(c, def, { aksi, m: def.awal(musim, c), g: {}, musim, batal, tombol: 'Simpan', lagi: true }) });
    }
    const h = validasi(def.skema(musim), c.body, { satuanLuas: c.data.faktorLuas() });
    def.periksa(h, musim);
    if (!h.sah) return c.halaman({ status: 422, judul: def.judulBaru, aktif: 'musim', remahRoti, isi: bungkusForm(c, def, { aksi, m: h.mentah, g: h.galat, musim, batal, tombol: 'Simpan', lagi: true }) });
    const id = c.db.sisip(def.tabel, { ...h.nilai, musim_id: musim.id });
    catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'buat', objek: def.objek, objekId: id, ip: c.ip });
    const lagi = c.body.get('lagi') === '1';
    return c.alihkan(lagi ? aksi : `/aplikasi/musim/${musim.id}#${def.jangkar}`, { t: 'ok', m: `${def.ringkas(h.nilai)} disimpan.` });
  };
}

function musimDariAnak(r) {
  return { id: r.musim_id, lahan_id: r.lahan_id, lahan_nama: r.lahan_nama, komoditas_label: r.musim_komoditas, musim: r.musim_nama, luas_tanam_m2: r.musim_luas_m2 };
}

function buatUbah(jenis) {
  const def = JENIS[jenis];
  return (c) => {
    const r = anakMilik(c.db, jenis, c.params.id, c.pengguna.id);
    const musim = musimMilik(c.db, r.musim_id, c.pengguna.id);
    const remahRoti = [...remahMusim(musimDariAnak(r)), { nama: def.judulUbah }];
    const aksi = `/aplikasi/${jenis}/${r.id}/ubah`;
    const batal = `/aplikasi/musim/${r.musim_id}#${def.jangkar}`;
    if (c.metode !== 'POST') return c.halaman({ judul: def.judulUbah, aktif: 'musim', remahRoti, isi: bungkusForm(c, def, { aksi, m: def.keForm(r), g: {}, musim, batal, tombol: 'Simpan perubahan' }) });
    const h = validasi(def.skema(musim), c.body, { satuanLuas: c.data.faktorLuas() });
    def.periksa(h, musim);
    if (!h.sah) return c.halaman({ status: 422, judul: def.judulUbah, aktif: 'musim', remahRoti, isi: bungkusForm(c, def, { aksi, m: h.mentah, g: h.galat, musim, batal, tombol: 'Simpan perubahan' }) });
    perbaruiMilik(c.db, def.tabel, r.id, c.pengguna.id, h.nilai);
    catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'ubah', objek: def.objek, objekId: r.id, ip: c.ip });
    return c.alihkan(`/aplikasi/musim/${r.musim_id}#${def.jangkar}`, { t: 'ok', m: 'Perubahan disimpan.' });
  };
}

function buatHapus(jenis) {
  const def = JENIS[jenis];
  return (c) => {
    const r = anakMilik(c.db, jenis, c.params.id, c.pengguna.id);
    if (c.metode === 'POST') {
      hapusMilik(c.db, def.tabel, r.id, c.pengguna.id);
      catatAudit(c.db, { penggunaId: c.pengguna.id, aksi: 'hapus', objek: def.objek, objekId: r.id, ip: c.ip });
      return c.alihkan(`/aplikasi/musim/${r.musim_id}#${def.jangkar}`, { t: 'ok', m: `${def.ringkas(r)} dihapus.` });
    }
    c.halaman({
      judul: def.judulHapus, aktif: 'musim',
      remahRoti: [...remahMusim(musimDariAnak(r)), { nama: def.judulHapus }],
      isi: html`<div class="callout danger"><p class="callout-title">${ikon('peringatan')}Hapus “${def.ringkas(r)}”?</p><p>Catatan ini akan dihapus permanen dan ringkasan musim dihitung ulang.</p></div>
${formulir(c, { aksi: `/aplikasi/${jenis}/${r.id}/hapus`, tombol: 'Ya, hapus', tombolKelas: 'btn btn-danger', batal: `/aplikasi/musim/${r.musim_id}#${def.jangkar}`, isi: html`` })}`
    });
  };
}

export function daftarkan(r) {
  for (const jenis of Object.keys(JENIS)) {
    r.form(`/aplikasi/musim/:id/${jenis}/baru`, buatBaru(jenis));
    r.form(`/aplikasi/${jenis}/:id/ubah`, buatUbah(jenis));
    r.form(`/aplikasi/${jenis}/:id/hapus`, buatHapus(jenis));
  }
}
