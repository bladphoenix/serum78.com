// Kalkulator kebutuhan kapur metode Al-dd (Kamprath): t/ha, kg per luas, g/m², dan perbandingan jenis kapur.
import { kerangka, angka, pilih, grid, kelompok, bidangLuas, pantau, statGrid, tabel, judulHasil, para, callout, ringkasMasukan, pasangAksi, tulisUrl, fmtUrl, fmtIsian, pesanGalat, langkahHitung, catatanSumber, muatPupuk, muatSatuan, labelSatuanPendek } from './core.js?v=bd4a9823a3';
import { kebutuhanKapur, fmtMassaKg } from './rumus.js?v=bd4a9823a3';
import { fmt, tengah, parseAngka } from '../agro.js?v=bd4a9823a3';
import { BAWAAN, KAPUR, FAKTOR_KAPUR, SUMBER } from './preset.js?v=bd4a9823a3';

const ID = 'kebutuhan-kapur';
const LAIN = 'lain';

/** Nilai setara CaCO₃ (%) produk dari kadar CaCO₃, atau dari CaO & MgO (bobot molekul). */
export function cceProduk(p) {
  const c = (p && p.kandungan) || {};
  if (c.CaCO3 !== undefined) return tengah(c.CaCO3);
  const v = (tengah(c.CaO) || 0) * 100.09 / 56.08 + (tengah(c.MgO) || 0) * 100.09 / 40.30;
  return v > 0 ? Math.round(v * 10) / 10 : null;
}

export async function mount(el, { params }) {
  const B = BAWAAN[ID];
  const P = (x) => params.get(x);
  const k = kerangka(el, { judul: 'Kalkulator kebutuhan kapur', ringkas: 'Dosis kapur dari Al dapat ditukar (Al-dd) hasil uji tanah, untuk berbagai jenis kapur.', ikon: 'tanah' });
  const [pupukData, satuanData] = await Promise.all([muatPupuk(), muatSatuan()]);
  const jenis = [
    ...KAPUR.map((x) => ({ id: `murni-${x.id}`, nama: `${x.nama} — murni`, cce: x.cce, grup: 'murni' })),
    ...pupukData.daftar.filter((p) => p.jenis === 'kapur' && cceProduk(p)).map((p) => ({ id: `produk-${p.slug}`, nama: `${p.nama} — data Serum78`, cce: cceProduk(p), grup: 'produk', halaman: p.halaman }))
  ];
  const fAl = angka({ label: 'Al dapat ditukar (Al-dd)', nilai: P('al') ?? B.alDd, satuan: 'cmol(+)/kg', min: 0, max: 30, hint: 'Dari hasil uji tanah (ekstrak KCl 1 N). 1 cmol(+)/kg = 1 me/100 g.' });
  const fUrl = P('f') ? parseAngka(P('f')) : null;
  const fCocok = FAKTOR_KAPUR.find((x) => x.nilai === fUrl);
  const fFaktorP = pilih({ label: 'Faktor pengali', opsi: [...FAKTOR_KAPUR.map((x) => ({ value: String(x.nilai), label: x.nama })), { value: LAIN, label: 'Lainnya — isi sendiri' }], nilai: fCocok ? String(fCocok.nilai) : P('f') ? LAIN : String(B.faktor), hint: '1,5 × Al-dd menetralkan sebagian besar Al yang meracuni. Pakai faktor lain hanya bila dianjurkan laboratorium atau penyuluh setempat.' });
  const fFaktor = angka({ label: 'Faktor (isi sendiri)', nilai: P('f') ?? B.faktor, lebihDari: 0, max: 5 });
  const fDalam = angka({ label: 'Kedalaman olah', nilai: P('d') ?? B.kedalaman, satuan: 'cm', lebihDari: 0, max: 60 });
  const fBd = angka({ label: 'Berat isi tanah (BD)', nilai: P('bd') ?? B.bd, satuan: 'g/cm³', lebihDari: 0, max: 2.5, hint: 'Dari uji fisik tanah. BD 1,0 g/cm³ dan kedalaman 20 cm = 2.000 ton tanah per hektare.' });
  const j0 = jenis.some((x) => x.id === P('kapur')) ? P('kapur') : `murni-${B.kapur}`;
  const fJenis = pilih({ label: 'Jenis kapur', opsi: [{ grup: 'Bahan murni (setara teoretis)', opsi: jenis.filter((x) => x.grup === 'murni').map((x) => ({ value: x.id, label: `${x.nama} · ${fmt(x.cce)}%` })) }, { grup: 'Produk di basis data', opsi: jenis.filter((x) => x.grup === 'produk').map((x) => ({ value: x.id, label: `${x.nama} · ±${fmt(x.cce)}%` })) }].filter((g) => g.opsi.length), nilai: j0 });
  const fCce = angka({ label: 'Nilai setara CaCO₃ bahan', nilai: P('cce') ?? (jenis.find((x) => x.id === j0) || { cce: 100 }).cce, satuan: '%', lebihDari: 0, max: 200, hint: 'Lihat label produk; bahan murni: kalsit 100%, dolomit 109%, kapur mati 136%, kapur tohor 179%.' });
  const fLuas = bidangLuas({ label: 'Luas lahan', nilai: P('luas') ?? B.luas, satuanNilai: P('satuan') || B.satuan }, satuanData.luas);
  k.form.append(kelompok('Hasil uji tanah', grid(fAl.el, fFaktorP.el, fFaktor.el, fDalam.el, fBd.el)), kelompok('Kapur & lahan', grid(fJenis.el, fCce.el, fLuas.el)));
  fJenis.select.addEventListener('change', () => { const j = jenis.find((x) => x.id === fJenis.nilai()); if (j) fCce.set(j.cce); });
  fFaktorP.select.addEventListener('change', () => { if (fFaktorP.nilai() !== LAIN) fFaktor.set(Number(fFaktorP.nilai())); });

  let url = '';
  function hitung() {
    fFaktor.el.hidden = fFaktorP.nilai() !== LAIN;
    let ok = true;
    const baca = (f) => { const r = f.baca(); if (!r.ok) ok = false; return r.nilai; };
    const alDd = baca(fAl);
    const faktor = fFaktorP.nilai() === LAIN ? baca(fFaktor) : Number(fFaktorP.nilai());
    const kedalamanCm = baca(fDalam);
    const bd = baca(fBd);
    const cce = baca(fCce);
    const luasM2 = fLuas.m2();
    if (luasM2 === null) ok = false;
    if (!ok) { pesanGalat(k.hasil); return; }
    const r = kebutuhanKapur({ alDd, faktor, kedalamanCm, bd, cce, luasM2 });
    const j = jenis.find((x) => x.id === fJenis.nilai());
    const sat = satuanData.luas.find((x) => x.kode === fLuas.satuan());
    const luasTeks = `${fmtIsian(fLuas.baca().nilai)} ${labelSatuanPendek(sat)}`;
    const luasM2Teks = sat.kode !== 'm2' ? ` (= ${fmt(luasM2)} m²)` : '';
    const nama = j ? j.nama : 'kapur';
    const isi = [
      ringkasMasukan([`Al-dd ${fmt(alDd, 2)} cmol(+)/kg`, `faktor ${fmt(faktor, 2)}`, `kedalaman ${fmt(kedalamanCm)} cm`, `BD ${fmt(bd, 2)} g/cm³`, `${nama}, setara CaCO₃ ${fmt(cce)}%`, `luas ${luasTeks}${luasM2Teks}`]),
      statGrid([
        { nilai: fmt(r.tHa, 2), satuan: 't/ha', label: `kebutuhan ${nama}` },
        { nilai: fmtMassaKg(r.kgLuas), satuan: '', label: `untuk ${luasTeks} (${fmt(r.kgLuas / 50, 1)} karung 50 kg)`, nada: 'gold' },
        { nilai: fmt(r.gM2, 0), satuan: 'g/m²', label: 'per meter persegi', nada: 'soil' },
        { nilai: fmt(r.caco3THa, 2), satuan: 't CaCO₃/ha', label: 'setara kalsit murni', nada: 'info' }
      ])
    ];
    if (alDd === 0) isi.push(callout('tip', 'Al-dd nol', 'Tanah tanpa Al dapat ditukar tidak memerlukan kapur untuk menetralkan Al. Pengapuran untuk tujuan lain (mis. menaikkan pH atau Ca) memakai metode berbeda.'));
    if (r.bertahap) isi.push(callout('warn', 'Dosis tinggi', `Kebutuhan lebih dari 4 t/ha. Sebaiknya diberikan bertahap (mis. dibagi dalam dua musim tanam) dan dicampur merata dengan tanah lapisan olah.`));
    isi.push(judulHasil('Perbandingan jenis kapur'), tabel({
      kepala: ['Jenis kapur', 'Setara CaCO₃', 't/ha', `Total (${luasTeks})`, 'Per m²'],
      baris: jenis.map((x) => { const t = r.caco3THa * 100 / x.cce; return [x.nama, `${fmt(x.cce)}%`, fmt(t, 2), fmtMassaKg(t * 1000 * luasM2 / 10000), `${fmt(t * 100, 0)} g`]; }),
      angka: [1, 2, 3, 4]
    }));
    isi.push(langkahHitung([
      `Kebutuhan kapur = ${fmt(faktor, 2)} × ${fmt(alDd, 2)} = ${fmt(r.meKapur, 2)} cmol(+)/kg (me/100 g).`,
      `Bobot tanah = ${fmt(kedalamanCm)} cm × ${fmt(bd, 2)} g/cm³ × 100 = ${fmt(r.bobotTanahTHa, 0)} t/ha.`,
      `1 me CaCO₃/100 g = 50 mg/100 g = 0,05% bobot tanah → CaCO₃ = ${fmt(r.meKapur, 2)} × 0,0005 × ${fmt(r.bobotTanahTHa, 0)} = ${fmt(r.caco3THa, 3)} t/ha.`,
      `${nama} = ${fmt(r.caco3THa, 3)} × 100 ÷ ${fmt(cce)} = ${fmt(r.tHa, 3)} t/ha.`,
      `Untuk ${luasTeks}: ${fmt(r.tHa, 3)} t/ha × ${fmt(luasM2 / 10000, 4)} ha = ${fmtMassaKg(r.kgLuas)}.`
    ]));
    isi.push(para('Anjuran umum: taburkan merata sekitar 1–2 minggu sebelum tanam (sebagian panduan 2–4 minggu) lalu campur dengan tanah. Kehalusan butir memengaruhi kecepatan reaksi; nilai setara CaCO₃ di sini belum memperhitungkan kehalusan.', 'calc-mini'));
    k.hasil.replaceChildren(...isi);
    url = tulisUrl(ID, { al: fmtUrl(alDd), f: fmtUrl(faktor), d: fmtUrl(kedalamanCm), bd: fmtUrl(bd), kapur: fJenis.nilai(), cce: fmtUrl(cce), luas: fmtUrl(fLuas.baca().nilai), satuan: fLuas.satuan() });
  }

  pantau(k.form, hitung);
  pasangAksi(k, { getUrl: () => url });
  catatanSumber(k, 'Sumber nilai bawaan', [SUMBER.kamprath, SUMBER.udel, 'nilai setara produk dihitung dari kadar CaO × 1,785 dan MgO × 2,484 (bobot molekul)']);
  hitung();
}
