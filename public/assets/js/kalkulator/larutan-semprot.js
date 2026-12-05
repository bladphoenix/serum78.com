// Kalkulator larutan semprot: konsentrasi × isi tangki, volume semprot × luas → jumlah tangki & total bahan.
import { kerangka, angka, pilih, segmen, grid, kelompok, bidangLuas, pantau, statGrid, tabel, judulHasil, para, daftar, callout, ringkasMasukan, pasangAksi, tulisUrl, fmtUrl, fmtIsian, pesanGalat, catatanSumber, muatSatuan, labelSatuanPendek } from './core.js?v=bd4a9823a3';
import { larutanSemprot } from './rumus.js?v=bd4a9823a3';
import { fmt } from '../agro.js?v=bd4a9823a3';
import { BAWAAN, SUMBER } from './preset.js?v=bd4a9823a3';

const ID = 'larutan-semprot';

export async function mount(el, { params }) {
  const B = BAWAAN[ID];
  const P = (x) => params.get(x);
  const k = kerangka(el, { judul: 'Kalkulator larutan semprot', ringkas: 'Takaran bahan per tangki, jumlah tangki, dan total bahan untuk luas lahan Anda.', ikon: 'hama' });
  const satuanData = await muatSatuan();
  const mode = segmen({ label: 'Saya tahu', opsi: [{ value: 'konsentrasi', label: 'Konsentrasi (per liter air)' }, { value: 'dosis', label: 'Dosis per hektare' }], nilai: P('mode') === 'dosis' ? 'dosis' : B.mode });
  const fJenis = pilih({ label: 'Bentuk bahan', opsi: [{ value: 'ml', label: 'Cair (ml)' }, { value: 'g', label: 'Padat/tepung (gram)' }], nilai: P('sb') === 'g' ? 'g' : B.satuanBahan });
  const fKons = angka({ label: 'Konsentrasi', nilai: P('kons') ?? B.konsentrasi, satuan: 'ml/L', lebihDari: 0, max: 1000, hint: 'Tertera di label, mis. "2 ml per liter air".' });
  const fDosis = angka({ label: 'Dosis per hektare', nilai: P('dosis') ?? B.dosis, satuan: 'L/ha', lebihDari: 0, max: 1000, hint: 'Tertera di label, mis. "1 L/ha".' });
  const fTangki = angka({ label: 'Isi tangki sprayer', nilai: P('tangki') ?? B.tangki, satuan: 'liter', lebihDari: 0, max: 5000 });
  const fVol = angka({ label: 'Volume semprot', nilai: P('vol') ?? B.volume, satuan: 'L/ha', lebihDari: 0, max: 5000, hint: 'Dari kalibrasi: air yang habis untuk 100 m² × 100 = L/ha.' });
  const fLuas = bidangLuas({ label: 'Luas yang disemprot', nilai: P('luas') ?? B.luas, satuanNilai: P('satuan') || B.satuan }, satuanData.luas);
  k.form.append(mode.el, kelompok('Bahan semprot', grid(fJenis.el, fKons.el, fDosis.el)), kelompok('Alat & lahan', grid(fTangki.el, fVol.el, fLuas.el)));

  let url = '';
  function hitung() {
    const m = mode.nilai();
    const sb = fJenis.nilai();
    fKons.el.hidden = m !== 'konsentrasi';
    fDosis.el.hidden = m !== 'dosis';
    fKons.el.querySelector('.unit').textContent = `${sb}/L`;
    fDosis.el.querySelector('.unit').textContent = sb === 'ml' ? 'L/ha' : 'kg/ha';
    let ok = true;
    const baca = (f) => { const r = f.baca(); if (!r.ok) ok = false; return r.nilai; };
    const kons = m === 'konsentrasi' ? baca(fKons) : null;
    const dosis = m === 'dosis' ? baca(fDosis) : null;
    const tangkiL = baca(fTangki);
    const volumeHa = baca(fVol);
    const luasM2 = fLuas.m2();
    if (luasM2 === null) ok = false;
    if (!ok) { pesanGalat(k.hasil); return; }
    const r = larutanSemprot({ mode: m, konsentrasi: kons, dosisHa: dosis * 1000, tangkiL, volumeHa, luasM2 });
    const sat = satuanData.luas.find((x) => x.kode === fLuas.satuan());
    const luasTeks = `${fmtIsian(fLuas.baca().nilai)} ${labelSatuanPendek(sat)}`;
    const luasM2Teks = sat.kode !== 'm2' ? ` (= ${fmt(luasM2)} m²)` : '';
    const besar = (x) => (x >= 1000 ? `${fmt(x / 1000, 2)} ${sb === 'ml' ? 'L' : 'kg'}` : `${fmt(x, x < 10 ? 2 : 1)} ${sb}`);
    const tangkiTeks = r.tangkiPenuh ? `${fmt(r.tangkiPenuh, 0)} tangki penuh${r.sisaL > 0.05 ? ` + ${fmt(r.sisaL, 1)} L` : ''}` : `${fmt(r.sisaL, 1)} L (kurang dari 1 tangki)`;
    const isi = [
      ringkasMasukan([m === 'konsentrasi' ? `konsentrasi ${fmt(kons, 2)} ${sb}/L` : `dosis ${fmt(dosis, 2)} ${sb === 'ml' ? 'L' : 'kg'}/ha`, `tangki ${fmt(tangkiL)} L`, `volume semprot ${fmt(volumeHa)} L/ha`, `luas ${luasTeks}${luasM2Teks}`]),
      statGrid([
        { nilai: besar(r.perTangki), satuan: 'per tangki', label: `untuk ${fmt(tangkiL)} L air` },
        { nilai: fmt(r.jumlahTangki, 2), satuan: 'tangki', label: tangkiTeks, nada: 'info' },
        { nilai: besar(r.totalBahan), satuan: 'total bahan', label: `untuk ${luasTeks}`, nada: 'gold' },
        { nilai: fmt(r.volumeTotal, r.volumeTotal < 100 ? 1 : 0), satuan: 'L air', label: 'total larutan', nada: 'soil' }
      ])
    ];
    if (m === 'dosis') isi.push(para(`Konsentrasi = ${fmt(dosis, 2)} ${sb === 'ml' ? 'L' : 'kg'}/ha × 1.000 ÷ ${fmt(volumeHa)} L/ha = ${fmt(r.konsentrasi, 3)} ${sb} per liter air.`));
    else isi.push(para(`Setara dosis ${besar(r.dosisHa)} per hektare pada volume semprot ${fmt(volumeHa)} L/ha.`, 'calc-mini'));
    // Pemeriksaan kewajaran: konsentrasi yang sangat tinggi biasanya tanda salah baca label (per tangki atau per hektare dikira per liter).
    if (r.konsentrasi > 20) isi.push(callout('warn', 'Periksa kembali takaran', m === 'dosis'
      ? `Hasil hitung ${fmt(r.konsentrasi, 1)} ${sb} per liter air tergolong sangat pekat. Periksa lagi dosis per hektare dan volume semprot hasil kalibrasi, dan jangan melebihi takaran label.`
      : `Konsentrasi ${fmt(r.konsentrasi, 1)} ${sb} per liter air tergolong sangat pekat. Pastikan angka di label memang per liter air (bukan per tangki atau per hektare) dan jangan melebihi takaran label.`));
    const ukuran = [...new Set([5, 10, 14, 15, 16, 17, 20, tangkiL])].sort((a, b) => a - b);
    isi.push(judulHasil('Takaran untuk ukuran tangki lain'), tabel({ kepala: ['Isi tangki', 'Bahan per tangki', `Tangki untuk ${luasTeks}`], baris: ukuran.map((t) => [`${fmt(t)} L`, besar(r.konsentrasi * t), fmt(r.volumeTotal / t, 2)]), angka: [1, 2] }));
    isi.push(callout('danger', 'Keselamatan', daftar([
      'Gunakan hanya pestisida terdaftar dan ikuti label: dosis/konsentrasi, cara pakai, interval, dan batas waktu sebelum panen.',
      'Pakai alat pelindung: sarung tangan, masker, kacamata, baju lengan panjang, dan sepatu bot.',
      'Larutkan bahan dalam sedikit air dulu, lalu tambahkan air sampai penuh. Jangan mencampur beberapa pestisida tanpa petunjuk label.',
      'Jangan menyemprot saat angin kencang, menjelang hujan, atau pada siang terik. Semprot searah angin.',
      'Jangan makan, minum, atau merokok saat menyemprot. Cuci alat dan tangan; buang sisa dan kemasan sesuai label, jangan dipakai ulang.'
    ])));
    isi.push(para('Utamakan pengendalian hama terpadu (PHT): semprot hanya bila serangan melewati ambang ekonomi.', 'calc-mini'));
    k.hasil.replaceChildren(...isi);
    url = tulisUrl(ID, { mode: m, sb, kons: kons ? fmtUrl(kons) : null, dosis: dosis ? fmtUrl(dosis) : null, tangki: fmtUrl(tangkiL), vol: fmtUrl(volumeHa), luas: fmtUrl(fLuas.baca().nilai), satuan: fLuas.satuan() });
  }

  pantau(k.form, hitung);
  pasangAksi(k, { getUrl: () => url });
  catatanSumber(k, 'Cara hitung', [SUMBER.alberta, 'nilai bawaan (2 ml/L, tangki 16 L, 400 L/ha) hanya contoh isian — ganti dengan label produk dan hasil kalibrasi alat Anda']);
  hitung();
}
