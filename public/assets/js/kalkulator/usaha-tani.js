// Kalkulator analisis usaha tani: biaya, penerimaan, pendapatan, R/C, B/C, BEP, per hektare, ekspor CSV.
import { h, s, kerangka, angka, pilih, bidangTeks, grid, kelompok, bidangLuas, barisDinamis, pantau, statGrid, tabel, judulHasil, para, callout, ringkasMasukan, pasangAksi, tulisUrl, fmtUrl, fmtIsian, pesanGalat, tombol, unduhBerkas, catatanSumber, muatSatuan, labelSatuanPendek } from './core.js?v=bd4a9823a3';
import { usahaTani, keCsv } from './rumus.js?v=bd4a9823a3';
import { fmt, fmtRupiah } from '../agro.js?v=bd4a9823a3';
import { BAWAAN, KATEGORI_BIAYA, SUMBER } from './preset.js?v=bd4a9823a3';

const ID = 'usaha-tani';
const namaKat = (id) => (KATEGORI_BIAYA.find((x) => x.id === id) || { nama: id }).nama;
const bersih = (t) => String(t || '').replace(/[|~]/g, '/');

export async function mount(el, { params }) {
  const B = BAWAAN[ID];
  const P = (x) => params.get(x);
  const k = kerangka(el, { judul: 'Kalkulator analisis usaha tani', ringkas: 'Biaya, penerimaan, pendapatan, R/C, B/C, dan titik impas (BEP) satu musim tanam.', ikon: 'data' });
  const satuanData = await muatSatuan();
  const dariUrl = !!P('r');
  const awal = dariUrl
    ? P('r').split('~').slice(0, 30).map((x) => { const [kategori, uraian, jumlah, satuan, harga] = x.split('|'); return { kategori, uraian, jumlah, satuan, harga }; })
    : B.biaya;
  const fLuas = bidangLuas({ label: 'Luas lahan', nilai: P('luas') ?? B.luas, satuanNilai: P('satuan') || B.satuan, hint: 'Hasil juga dinormalkan per hektare.' }, satuanData.luas);
  const fProd = angka({ label: 'Produksi', nilai: P('prod') ?? B.produksi, satuan: 'kg', min: 0 });
  const fSatP = bidangTeks({ label: 'Bentuk hasil', nilai: P('sp') ?? B.satuanProduk, placeholder: 'mis. kg GKP' });
  const fHarga = angka({ label: 'Harga jual', nilai: P('harga') ?? B.harga, satuan: 'Rp/kg', min: 0 });
  const daftarBiaya = barisDinamis({
    maks: 30, min: 1, labelTambah: 'Tambah baris biaya', judulBaris: (i) => `Biaya ${i + 1}`,
    buat: (d) => {
      const fKat = pilih({ label: 'Kategori', opsi: KATEGORI_BIAYA.map((x) => ({ value: x.id, label: x.nama })), nilai: KATEGORI_BIAYA.some((x) => x.id === d.kategori) ? d.kategori : 'lainnya', lebar: true });
      const fUr = bidangTeks({ label: 'Uraian', nilai: d.uraian || '', placeholder: 'mis. Urea', lebar: true });
      // Kosong = 0, agar baris baru tidak langsung memunculkan galat dan menyembunyikan hasil.
      const fJ = angka({ label: 'Jumlah', nilai: d.jumlah ?? '', min: 0, wajib: false, placeholder: '0' });
      const fS = bidangTeks({ label: 'Satuan', nilai: d.satuan || '', placeholder: 'kg, HOK, ha' });
      const fH = angka({ label: 'Harga satuan', nilai: d.harga ?? '', satuan: 'Rp', min: 0, lebar: true, wajib: false, placeholder: '0' });
      const info = h('p', { class: 'hint field-lebar' });
      return { els: [fKat.el, fUr.el, fJ.el, fS.el, fH.el, info], fKat, fUr, fJ, fS, fH, info, fokus: () => fUr.input.focus() };
    }
  });
  awal.forEach((d) => daftarBiaya.tambah(d));
  k.form.append(kelompok('Lahan & hasil', grid(fLuas.el, fProd.el, fSatP.el, fHarga.el)), kelompok('Biaya produksi satu musim', para('Tenaga kerja: isi jumlah HOK (hari orang kerja) dan upah per HOK.', 'calc-mini'), daftarBiaya.el));
  let contoh = !dariUrl;
  k.form.addEventListener('input', (e) => { if (e.isTrusted) contoh = false; });

  let url = '';
  let terakhir = null;
  function hitung() {
    let ok = true;
    const baca = (f) => { const r = f.baca(); if (!r.ok) ok = false; return r.nilai; };
    const biaya = daftarBiaya.items.map((it) => {
      const row = { kategori: it.fKat.nilai(), uraian: it.fUr.nilai() || namaKat(it.fKat.nilai()), jumlah: baca(it.fJ) || 0, satuan: it.fS.nilai(), harga: baca(it.fH) || 0 };
      it.info.textContent = `Nilai: ${fmtRupiah(row.jumlah * row.harga)}`;
      return row;
    });
    const produksi = baca(fProd);
    const harga = baca(fHarga);
    const luasM2 = fLuas.m2();
    if (luasM2 === null) ok = false;
    if (!ok) { pesanGalat(k.hasil); return; }
    const r = usahaTani({ biaya, produksi, harga, luasM2 });
    terakhir = { r, biaya, produksi, harga, luasM2 };
    const sat = satuanData.luas.find((x) => x.kode === fLuas.satuan());
    const luasTeks = `${fmtIsian(fLuas.baca().nilai)} ${labelSatuanPendek(sat)}`;
    const luasM2Teks = sat.kode !== 'm2' ? ` (= ${fmt(luasM2)} m²)` : '';
    const produk = fSatP.nilai() || 'kg';
    const isi = [ringkasMasukan([`luas ${luasTeks}${luasM2Teks}`, `produksi ${fmt(produksi)} ${produk}`, `harga ${fmtRupiah(harga)}/kg`])];
    if (contoh) isi.push(callout('note', 'Angka contoh', 'Nilai bawaan adalah contoh padi sawah 1 ha (HET pupuk bersubsidi dan HPP gabah dari regulasi; harga lain hanya ilustrasi). Ganti dengan biaya dan harga di tempat Anda.'));
    isi.push(statGrid([
      { nilai: fmtRupiah(r.total), satuan: '', label: 'total biaya produksi' },
      { nilai: fmtRupiah(r.penerimaan), satuan: '', label: 'penerimaan (produksi × harga)', nada: 'info' },
      { nilai: fmtRupiah(r.pendapatan), satuan: '', label: r.pendapatan >= 0 ? 'pendapatan (keuntungan)' : 'rugi', nada: r.pendapatan >= 0 ? 'gold' : 'soil' },
      { nilai: r.rc !== null ? fmt(r.rc, 2) : '–', satuan: 'R/C', label: r.rc === null ? '' : r.rc > 1 ? 'lebih dari 1: layak secara finansial' : r.rc === 1 ? 'impas' : 'kurang dari 1: rugi' },
      { nilai: r.bc !== null ? fmt(r.bc, 2) : '–', satuan: 'B/C', label: 'pendapatan ÷ biaya' },
      { nilai: r.bepHarga !== null ? fmtRupiah(r.bepHarga) : '–', satuan: 'per kg', label: 'BEP harga (harga jual minimal agar impas)', nada: 'soil' },
      { nilai: r.bepProduksi !== null ? fmt(r.bepProduksi, 0) : '–', satuan: produk, label: 'BEP produksi (hasil minimal agar impas)', nada: 'soil' }
    ]));
    const kat = KATEGORI_BIAYA.filter((x) => r.perKategori[x.id] > 0);
    if (kat.length) {
      const maks = Math.max(...kat.map((x) => r.perKategori[x.id]));
      const bar = h('div', { class: 'calc-bar', role: 'img', 'aria-label': 'Komposisi biaya per kategori' });
      for (const x of kat) {
        const v = r.perKategori[x.id];
        bar.append(h('span', { text: x.nama }), h('span', { class: 'bar-track' }, s('svg', { viewBox: '0 0 100 10', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, s('rect', { class: 'bar-isi', x: 0, y: 0, height: 10, width: Math.max(0.5, v / maks * 100).toFixed(1) }))), h('span', { class: 'num', text: `${fmt(v / r.total * 100, 1)}%` }));
      }
      isi.push(judulHasil('Komposisi biaya'), bar, tabel({ kepala: ['Kategori', 'Biaya', 'Porsi', 'Per hektare'], baris: kat.map((x) => [x.nama, fmtRupiah(r.perKategori[x.id]), `${fmt(r.perKategori[x.id] / r.total * 100, 1)}%`, fmtRupiah(r.perKategori[x.id] / (luasM2 / 10000))]), angka: [1, 2, 3], kaki: ['Total', fmtRupiah(r.total), '100%', fmtRupiah(r.perHa.biaya)] }));
    }
    isi.push(judulHasil('Rincian biaya'), tabel({ kepala: ['Uraian', 'Jumlah', 'Harga satuan', 'Nilai'], baris: r.rows.map((x) => [x.uraian, `${fmt(x.jumlah)} ${x.satuan || ''}`.trim(), fmtRupiah(x.harga), fmtRupiah(x.nilai)]), angka: [1, 2, 3] }));
    isi.push(judulHasil('Dinormalkan per hektare'), tabel({ kepala: ['Uraian', 'Per hektare'], baris: [['Produksi', `${fmt(r.perHa.produksi, 0)} ${produk}`], ['Biaya', fmtRupiah(r.perHa.biaya)], ['Penerimaan', fmtRupiah(r.perHa.penerimaan)], ['Pendapatan', fmtRupiah(r.perHa.pendapatan)]], angka: [1] }));
    isi.push(para('R/C = penerimaan ÷ biaya; B/C = pendapatan ÷ biaya. Analisis ini belum memasukkan biaya tenaga kerja keluarga yang tidak dibayar, bunga modal, dan penyusutan alat kecuali Anda menambahkannya sebagai baris biaya.', 'calc-mini'));
    k.hasil.replaceChildren(...isi);
    url = tulisUrl(ID, { luas: fmtUrl(fLuas.baca().nilai), satuan: fLuas.satuan(), prod: fmtUrl(produksi), sp: produk, harga: fmtUrl(harga), r: biaya.map((x) => [x.kategori, bersih(x.uraian), fmtUrl(x.jumlah), bersih(x.satuan), fmtUrl(x.harga)].join('|')).join('~') });
  }

  const csv = (pemisah) => () => {
    if (!terakhir) return;
    const { r, produksi, harga, luasM2 } = terakhir;
    const baris = [['Kategori', 'Uraian', 'Jumlah', 'Satuan', 'Harga satuan (Rp)', 'Nilai (Rp)'], ...r.rows.map((x) => [namaKat(x.kategori), x.uraian, x.jumlah, x.satuan, x.harga, x.nilai]), [],
      ['Luas (m2)', luasM2], ['Produksi (kg)', produksi], ['Harga jual (Rp/kg)', harga], ['Total biaya (Rp)', r.total], ['Penerimaan (Rp)', r.penerimaan], ['Pendapatan (Rp)', r.pendapatan],
      ['R/C', r.rc !== null ? Math.round(r.rc * 1000) / 1000 : ''], ['B/C', r.bc !== null ? Math.round(r.bc * 1000) / 1000 : ''], ['BEP harga (Rp/kg)', r.bepHarga !== null ? Math.round(r.bepHarga * 100) / 100 : ''], ['BEP produksi (kg)', r.bepProduksi !== null ? Math.round(r.bepProduksi * 100) / 100 : '']];
    unduhBerkas(`analisis-usaha-tani${pemisah === ';' ? '-excel' : ''}.csv`, keCsv(baris, pemisah), 'text/csv;charset=utf-8');
  };
  pantau(k.form, hitung);
  pasangAksi(k, { getUrl: () => url, ekstra: [tombol('Unduh CSV', { nama: 'unduh', onClick: csv(',') }), tombol('CSV untuk Excel', { nama: 'unduh', onClick: csv(';') })] });
  catatanSumber(k, 'Sumber harga contoh', [SUMBER.het, SUMBER.hpp, 'harga benih, pestisida, upah, sewa traktor, dan sewa lahan hanya ilustrasi']);
  hitung();
}
