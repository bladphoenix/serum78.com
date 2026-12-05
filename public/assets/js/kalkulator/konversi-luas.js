// Kalkulator konversi luas (satuan baku & lokal dari satuan.json) dan konversi hasil per luas.
import { kerangka, angka, grid, kelompok, pantau, tabel, judulHasil, para, ringkasMasukan, pasangAksi, tulisUrl, fmtUrl, fmtIsian, pesanGalat, muatSatuan, labelSatuanPendek } from './core.js?v=bd4a9823a3';
import { konversiLuasSemua, daftarSatuanHasil, konversiHasil } from './rumus.js?v=bd4a9823a3';
import { fmt } from '../agro.js?v=bd4a9823a3';
import { BAWAAN } from './preset.js?v=bd4a9823a3';

const ID = 'konversi-luas';
/** Nilai hasil konversi: bilangan < 1 ditampilkan dengan ±4 angka bermakna (0,0175 km², bukan 0,02). */
export function tampil(x) {
  const a = Math.abs(x);
  if (!Number.isFinite(x)) return '–';
  if (a === 0) return '0';
  if (a >= 1000) return fmt(x, 0);
  if (a >= 100) return fmt(x, 1);
  if (a >= 1) return fmt(x, 2);
  return fmt(x, Math.min(10, 3 - Math.floor(Math.log10(a))));
}

export async function mount(el, { params }) {
  const B = BAWAAN[ID];
  const P = (x) => params.get(x);
  const k = kerangka(el, { judul: 'Konversi satuan luas & hasil panen', ringkas: 'Ubah hektare, are, m², dan satuan lokal (bata, tumbak, ru, bau, rante, dll.), serta hasil per luas.', ikon: 'luas' });
  const satuanData = await muatSatuan();
  const luas = satuanData.luas;
  const hasilList = daftarSatuanHasil(luas);
  const fNilai = angka({ label: 'Luas', nilai: P('n') ?? B.nilai, lebihDari: 0, unitOpsi: luas.map((x) => ({ value: x.kode, label: labelSatuanPendek(x) })), unitNilai: luas.some((x) => x.kode === P('s')) ? P('s') : B.satuan, unitLabel: 'Satuan asal' });
  const fHasil = angka({ label: 'Hasil panen per luas', nilai: P('h') ?? B.hasil, min: 0, unitOpsi: hasilList.map((x) => ({ value: x.kode, label: x.kode.replace('m2', 'm²') })), unitNilai: hasilList.some((x) => x.kode === P('hs')) ? P('hs') : B.hasilSatuan, unitLabel: 'Satuan hasil', hint: 'Mis. 6 t/ha gabah.' });
  k.form.append(kelompok('Konversi luas', grid(fNilai.el)), kelompok('Konversi hasil per luas', grid(fHasil.el)));

  let url = '';
  function hitung() {
    const a = fNilai.baca();
    const b = fHasil.baca();
    if (!a.ok || !b.ok) { pesanGalat(k.hasil); return; }
    const asal = luas.find((x) => x.kode === fNilai.satuan());
    const rows = konversiLuasSemua(a.nilai, asal.kode, luas);
    const hs = hasilList.find((x) => x.kode === fHasil.satuan());
    const rh = konversiHasil(b.nilai, hs.kode, hasilList);
    const isi = [
      ringkasMasukan([`${fmtIsian(a.nilai)} ${asal.nama}`, `hasil ${fmtIsian(b.nilai)} ${hs.kode.replace('m2', 'm²')}`]),
      judulHasil(`${fmtIsian(a.nilai)} ${asal.nama.toLowerCase()} sama dengan`),
      tabel({ kepala: ['Satuan', 'Nilai', '1 satuan =', 'Daerah pemakaian', 'Keterangan'], baris: rows.map((x) => [x.nama, tampil(x.nilai), `${fmt(x.m2, 2)} m²`, x.wilayah || '–', x.keterangan || (x.baku ? 'Satuan baku' : '–')]), angka: [1, 2] }),
      judulHasil(`Hasil ${fmtIsian(b.nilai)} ${hs.kode.replace('m2', 'm²')} sama dengan`),
      tabel({ kepala: ['Satuan hasil', 'Nilai'], baris: rh.map((x) => [x.nama, tampil(x.nilai)]), angka: [1] }),
      para(`1 ha = 100 are = 10.000 m²; 1 t/ha = 0,1 kg/m² = 10 kw/ha. Satuan lokal (bata, tumbak, ru, bau, rante, dan lainnya) berbeda antardaerah — pastikan nilainya di desa Anda. ${satuanData.sumber ? `Sumber: ${satuanData.sumber}.` : ''}`, 'calc-mini')
    ];
    k.hasil.replaceChildren(...isi);
    url = tulisUrl(ID, { n: fmtUrl(a.nilai), s: asal.kode, h: fmtUrl(b.nilai), hs: hs.kode });
  }

  pantau(k.form, hitung);
  pasangAksi(k, { getUrl: () => url });
  hitung();
}
