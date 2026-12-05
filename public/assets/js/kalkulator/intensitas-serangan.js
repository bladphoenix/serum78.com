// Kalkulator intensitas serangan OPT: kerusakan mutlak I = n ÷ N × 100% dan tidak mutlak (skor)
// I = Σ(nᵢ × vᵢ) ÷ (Z × N) × 100%, dengan kategori serangan dari Juknis Pengamatan OPT-DPI (Ditlin TP 2018).
import { h, kerangka, angka, pilih, segmen, grid, kelompok, pantau, statGrid, tabel, judulHasil, para, callout, ringkasMasukan, pasangAksi, tulisUrl, fmtUrl, pesanGalat, langkahHitung, catatanSumber, tautan } from './core.js?v=bd4a9823a3';
import { intensitasMutlak, intensitasSkor, kategoriSerangan, desimalPersen } from './rumus.js?v=bd4a9823a3';
import { fmt, parseAngka } from '../agro.js?v=bd4a9823a3';
import { BAWAAN, KATEGORI_SERANGAN, SKALA_SKOR, UNIT_PENGAMATAN, SUMBER } from './preset.js?v=bd4a9823a3';

const ID = 'intensitas-serangan';
const NADA = { nihil: 'info', ringan: '', sedang: 'gold', berat: 'soil', puso: 'bahaya' };
/** Persen intensitas untuk tampilan: 2 desimal, lebih bila perlu agar tidak tampak tepat di batas kategori. */
const fmtI = (persen, acuan = persen) => fmt(persen, desimalPersen(acuan));

/** Tabel kategori dua kolom (muat di 320 px); baris kategori hasil ditandai kelas + teks "← hasil ini" (bukan hanya warna). */
function tabelKategori(kat) {
  return h('div', { class: 'table-wrap' }, h('table', { class: 'table-compact calc-kategori' },
    h('caption', { text: 'Kriteria intensitas serangan (Direktorat Perlindungan Tanaman Pangan, 2018)' }),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Kategori' }), h('th', { scope: 'col', text: 'Intensitas (I)' }))),
    h('tbody', {}, KATEGORI_SERANGAN.map((x) => {
      const ya = kat && kat.id === x.id;
      return h('tr', { class: ya ? 'calc-cocok' : null },
        h('th', { scope: 'row' }, x.nama, ya ? h('strong', { class: 'calc-tanda', text: ' ←\u00a0hasil\u00a0ini' }) : null),
        h('td', { text: x.teks }));
    }))));
}

// Tautan hanya ke halaman yang pasti ada (uji statis.test.mjs memeriksa setiap URL internal di modul ini).
function catatanKategori() {
  return callout('note', 'Kategori serangan bukan ambang pengendalian',
    h('p', {}, 'Kategori ini untuk pelaporan dan perbandingan. Keputusan mengendalikan memakai ambang ekonomi atau ambang pengendalian masing-masing OPT, yang dinyatakan dalam kepadatan hama (mis. ekor per rumpun) atau persentase kerusakan tertentu. Ambang tiap OPT, bila tersedia, tercantum di halamannya dalam ',
      tautan('/opt/', 'basis data OPT'), '; prinsip pengendaliannya di ', tautan('/budidaya/pengendalian-hama-terpadu/', 'pengendalian hama terpadu'), '.'));
}

export function mount(el, { params }) {
  const B = BAWAAN[ID];
  const P = (x) => params.get(x);
  const k = kerangka(el, { judul: 'Kalkulator intensitas serangan OPT', ringkas: 'Persentase kerusakan oleh hama atau penyakit dari hasil pengamatan, beserta kategori ringan, sedang, berat, dan puso.', ikon: 'hama' });

  const mode = segmen({ label: 'Jenis kerusakan', opsi: [{ value: 'mutlak', label: 'Mutlak (unit terserang)' }, { value: 'skor', label: 'Tidak mutlak (skor)' }], nilai: P('mode') === 'skor' ? 'skor' : P('mode') === 'mutlak' ? 'mutlak' : B.mode });
  const unit0 = UNIT_PENGAMATAN.includes(P('u')) ? P('u') : B.unit;
  const fUnit = pilih({ label: 'Unit yang diamati', opsi: UNIT_PENGAMATAN.map((u) => ({ value: u, label: u[0].toUpperCase() + u.slice(1) })), nilai: unit0, hint: 'Satu unit = satu tanaman, rumpun, daun, buah, dan sebagainya — sesuai pedoman pengamatan OPT yang dipakai.' });

  // --- mutlak
  const fN = angka({ label: 'Jumlah unit diamati (N)', nilai: P('total') ?? B.total, satuan: unit0, bulat: true, lebihDari: 0 });
  const fn = angka({ label: 'Jumlah unit terserang (n)', nilai: P('n') ?? B.n, satuan: unit0, bulat: true, min: 0, hint: 'Unit yang rusak seluruhnya atau dianggap rusak seluruhnya: layu, mati, sundep/beluk, buah busuk.' });
  const gMutlak = kelompok('Kerusakan mutlak', grid(fN.el, fn.el));

  // --- skor (baris dinamis sesuai skala)
  const z0 = Number(P('z'));
  const skala = segmen({ label: 'Skala skor', opsi: SKALA_SKOR.map((z) => ({ value: String(z), label: `0–${z}` })), nilai: String(SKALA_SKOR.includes(z0) ? z0 : B.skala) });
  const awalSkor = P('s') !== null ? P('s').split('~') : B.skor.map(String);
  const wadahSkor = h('div', { class: 'calc-grid calc-skor' });
  let baris = [];
  const satuanKini = () => fUnit.nilai();
  function bangunSkor(nilaiLama) {
    const Z = Number(skala.nilai());
    baris = [];
    for (let v = 0; v <= Z; v++) {
      const hint = v === 0 ? 'tanpa gejala (sehat)' : v === Z ? 'kerusakan terberat' : '';
      const fld = angka({ label: `Skor ${v}`, nilai: nilaiLama[v] ?? '', satuan: satuanKini(), bulat: true, min: 0, wajib: false, placeholder: '0', hint });
      baris.push(fld);
    }
    wadahSkor.replaceChildren(...baris.map((x) => x.el));
  }
  bangunSkor(awalSkor);
  skala.el.addEventListener('change', () => bangunSkor(baris.map((x) => x.input.value)));
  const gSkor = kelompok('Kerusakan tidak mutlak (skor)', skala.el,
    para('Isi jumlah unit untuk setiap skor. Skor 0 = sehat; skor tertinggi = kerusakan terberat. Batas tiap skor mengikuti pedoman pengamatan OPT yang dipakai.', 'hint'),
    wadahSkor);

  k.form.append(mode.el, grid(fUnit.el), gMutlak, gSkor);
  fUnit.select.addEventListener('change', () => {
    for (const f of [fN, fn, ...baris]) { const u = f.el.querySelector('.unit'); if (u) u.textContent = satuanKini(); }
  });

  let url = '';
  function hitung() {
    const m = mode.nilai();
    gMutlak.hidden = m !== 'mutlak';
    gSkor.hidden = m !== 'skor';
    const unit = satuanKini();
    if (m === 'mutlak') {
      const rN = fN.baca();
      const rn = fn.baca();
      if (!rN.ok || !rn.ok) { pesanGalat(k.hasil); return; }
      if (rn.nilai > rN.nilai) { fn.galat('Tidak boleh lebih dari jumlah unit yang diamati.'); pesanGalat(k.hasil); return; }
      const r = intensitasMutlak({ n: rn.nilai, N: rN.nilai });
      const kat = kategoriSerangan(r.persen);
      k.hasil.replaceChildren(
        ringkasMasukan([`${fmt(r.n, 0)} dari ${fmt(r.N, 0)} ${unit} terserang`, 'kerusakan mutlak']),
        statGrid([
          { nilai: fmtI(r.persen), satuan: '%', label: 'intensitas serangan (kerusakan mutlak)', nada: NADA[kat.id] },
          { nilai: kat.nama, label: kat.id === 'nihil' ? 'tidak ada unit yang terserang' : `kategori serangan (${kat.teks})`, nada: NADA[kat.id] },
          { nilai: fmt(r.sehat, 0), satuan: unit, label: `tidak terserang (${fmtI(100 - r.persen, r.persen)}%)`, nada: 'info' }
        ]),
        tabelKategori(kat),
        langkahHitung([
          `I = n ÷ N × 100% = ${fmt(r.n, 0)} ÷ ${fmt(r.N, 0)} × 100% = ${fmtI(r.persen)}%`,
          kat.id === 'nihil' ? 'I = 0% → tidak ada serangan' : `${fmtI(r.persen)}% → kategori ${kat.nama} (${kat.teks})`
        ]),
        catatanKategori());
      url = tulisUrl(ID, { mode: 'mutlak', u: unit, total: fmtUrl(r.N), n: fmtUrl(r.n) });
      return;
    }
    const Z = Number(skala.nilai());
    let ok = true;
    const jumlah = baris.map((f) => { const r = f.baca(); if (!r.ok) ok = false; return r.nilai === null ? 0 : r.nilai; });
    if (!ok) { pesanGalat(k.hasil); return; }
    const r = intensitasSkor({ jumlah, skorMaks: Z });
    url = tulisUrl(ID, { mode: 'skor', u: unit, z: String(Z), s: baris.map((f) => { const v = parseAngka(f.input.value); return Number.isFinite(v) ? fmtUrl(v) : ''; }).join('~') });
    if (!r) { pesanGalat(k.hasil, 'Isi jumlah unit pada minimal satu skor.'); return; }
    const kat = kategoriSerangan(r.persen);
    k.hasil.replaceChildren(
      ringkasMasukan([`${fmt(r.N, 0)} ${unit} diamati`, `skala skor 0–${Z}`, 'kerusakan tidak mutlak']),
      statGrid([
        { nilai: fmtI(r.persen), satuan: '%', label: 'intensitas serangan (kerusakan tidak mutlak)', nada: NADA[kat.id] },
        { nilai: kat.nama, label: kat.id === 'nihil' ? 'semua unit bernilai skor 0' : `kategori serangan (${kat.teks})`, nada: NADA[kat.id] },
        { nilai: fmt(r.persenBergejala, 2), satuan: '%', label: `${unit} bergejala (skor ≥ 1): ${fmt(r.bergejala, 0)} dari ${fmt(r.N, 0)}`, nada: 'info' },
        { nilai: fmt(r.jumlahNilai, 0), satuan: '', label: `Σ(nᵢ × vᵢ); pembagi Z × N = ${fmt(Z * r.N, 0)}`, nada: 'soil' }
      ]),
      judulHasil('Rincian per skor'),
      tabel({
        kepala: ['Skor (v)', `Jumlah ${unit} (n)`, 'n × v', `Bagian dari ${unit} diamati`],
        baris: r.baris.map((b) => [String(b.skor), fmt(b.n, 0), fmt(b.nv, 0), `${fmt(b.persenUnit, 1)}%`]),
        angka: [1, 2, 3],
        kaki: ['Jumlah', fmt(r.N, 0), fmt(r.jumlahNilai, 0), '100%']
      }),
      tabelKategori(kat),
      langkahHitung([
        `Σ(nᵢ × vᵢ) = ${r.baris.map((b) => `${b.skor} × ${fmt(b.n, 0)}`).join(' + ')} = ${fmt(r.jumlahNilai, 0)}`,
        `Z × N = ${Z} × ${fmt(r.N, 0)} = ${fmt(Z * r.N, 0)}`,
        `I = ${fmt(r.jumlahNilai, 0)} ÷ ${fmt(Z * r.N, 0)} × 100% = ${fmtI(r.persen)}%`,
        kat.id === 'nihil' ? 'I = 0% → tidak ada serangan' : `${fmtI(r.persen)}% → kategori ${kat.nama} (${kat.teks})`
      ]),
      para('Intensitas tidak mutlak selalu sama dengan atau lebih kecil daripada persentase unit bergejala, karena unit dengan kerusakan ringan hanya dihitung sebagian.', 'calc-mini'),
      catatanKategori());
  }

  pantau(k.form, hitung);
  pasangAksi(k, { getUrl: () => url });
  catatanSumber(k, 'Sumber', [SUMBER.juknisOpt, SUMBER.townsend]);
  hitung();
}
