// Kalkulator ubinan: bobot ubinan → produktivitas GKP & GKG (t/ha), beras, dan produksi untuk luas tertentu.
import { kerangka, angka, pilih, segmen, grid, kelompok, bidangLuas, pantau, statGrid, tabel, judulHasil, para, callout, ringkasMasukan, pasangAksi, tulisUrl, fmtUrl, fmtIsian, pesanGalat, catatanSumber, muatSatuan, labelSatuanPendek } from './core.js?v=bd4a9823a3';
import { ubinan, fmtMassaKg } from './rumus.js?v=bd4a9823a3';
import { fmt, populasiPerM2 } from '../agro.js?v=bd4a9823a3';
import { BAWAAN, SUMBER, KONVERSI_GKP_GKG_BPS } from './preset.js?v=bd4a9823a3';

const ID = 'ubinan';
const POLA = [
  { id: 'tegel-25', nama: 'Tegel 25 × 25 cm', pola: { tipe: 'persegi', jarak_cm: [25, 25] } },
  { id: 'tegel-20', nama: 'Tegel 20 × 20 cm', pola: { tipe: 'persegi', jarak_cm: [20, 20] } },
  { id: 'tegel-30', nama: 'Tegel 30 × 30 cm', pola: { tipe: 'persegi', jarak_cm: [30, 30] } },
  { id: 'jarwo-21', nama: 'Jajar legowo 2:1 (25 × 12,5 × 50 cm)', pola: { tipe: 'legowo', jarak_cm: [25, 12.5], lorong_cm: 50, baris_per_unit: 2 } },
  { id: 'lain', nama: 'Lainnya — isi luas per rumpun', pola: null }
];
const luasRumpun = (id) => { const p = POLA.find((x) => x.id === id); return p && p.pola ? Math.round(1 / populasiPerM2(p.pola) * 1e6) / 1e6 : null; };

export async function mount(el, { params }) {
  const B = BAWAAN[ID];
  const P = (x) => params.get(x);
  const k = kerangka(el, { judul: 'Kalkulator ubinan', ringkas: 'Taksir produktivitas padi (GKP, GKG, beras) dari hasil panen petak ubinan.', ikon: 'panen' });
  const satuanData = await muatSatuan();
  const mode = segmen({ label: 'Cara menentukan luas ubinan', opsi: [{ value: 'ukuran', label: 'Ukuran petak (p × l)' }, { value: 'rumpun', label: 'Jumlah rumpun × luas per rumpun' }], nilai: P('mode') === 'rumpun' ? 'rumpun' : B.mode });
  const fP = angka({ label: 'Panjang petak', nilai: P('p') ?? B.panjang, satuan: 'm', lebihDari: 0, max: 100 });
  const fL = angka({ label: 'Lebar petak', nilai: P('l') ?? B.lebar, satuan: 'm', lebihDari: 0, max: 100, hint: 'Petak ubinan BPS: 2,5 × 2,5 m.' });
  const fN = angka({ label: 'Jumlah rumpun dipanen', nilai: P('n') ?? B.rumpun, lebihDari: 0, bulat: true });
  const pola0 = POLA.some((x) => x.id === P('pola')) ? P('pola') : 'tegel-25';
  const fPola = pilih({ label: 'Jarak tanam', opsi: POLA.map((x) => ({ value: x.id, label: x.nama })), nilai: pola0 });
  const fLR = angka({ label: 'Luas per rumpun', nilai: P('lr') ?? luasRumpun(pola0) ?? 0.0625, satuan: 'm²', lebihDari: 0, max: 10, hint: 'Legowo 2:1 = 1 ÷ 21,33 rumpun/m² = 0,046875 m².' });
  const gUkuran = grid(fP.el, fL.el);
  const gRumpun = grid(fN.el, fPola.el, fLR.el);
  const fBobot = angka({ label: 'Bobot gabah ubinan', nilai: P('kg') ?? B.bobot, satuan: 'kg', lebihDari: 0, max: 1000, hint: 'Gabah dirontok dan dibersihkan, ditimbang saat panen.' });
  const fKa = angka({ label: 'Kadar air saat timbang', nilai: P('ka') ?? B.ka, satuan: '%', min: 0, max: 60 });
  const fKa0 = angka({ label: 'Kadar air acuan GKG', nilai: P('ka0') ?? B.kaAcuan, satuan: '%', min: 0, max: 30 });
  const fRend = angka({ label: 'Rendemen GKG → beras', nilai: P('rend') ?? B.rendemen, satuan: '%', lebihDari: 0, max: 100, hint: 'Angka nasional SKGB 2018 (BPS): 64,02%.' });
  const fLuas = bidangLuas({ label: 'Luas lahan untuk taksiran produksi', nilai: P('luas') ?? B.luas, satuanNilai: P('satuan') || B.satuan }, satuanData.luas);
  k.form.append(mode.el, kelompok('Luas ubinan', gUkuran, gRumpun), kelompok('Hasil timbang', grid(fBobot.el, fKa.el, fKa0.el, fRend.el, fLuas.el)));
  fPola.select.addEventListener('change', () => { const v = luasRumpun(fPola.nilai()); if (v) fLR.set(v); });

  let url = '';
  function hitung() {
    const m = mode.nilai();
    gUkuran.hidden = m !== 'ukuran';
    gRumpun.hidden = m !== 'rumpun';
    let ok = true;
    const baca = (f) => { const r = f.baca(); if (!r.ok) ok = false; return r.nilai; };
    let luasUbinan = null;
    let teksUbinan = '';
    if (m === 'ukuran') {
      const p = baca(fP);
      const l = baca(fL);
      if (ok) { luasUbinan = p * l; teksUbinan = `${fmt(p, 2)} × ${fmt(l, 2)} m = ${fmt(luasUbinan, 2)} m²`; }
    } else {
      const n = baca(fN);
      const lr = baca(fLR);
      if (ok) { luasUbinan = n * lr; teksUbinan = `${fmt(n, 0)} rumpun × ${fmt(lr, 4)} m² = ${fmt(luasUbinan, 2)} m²`; }
    }
    const kg = baca(fBobot);
    const ka = baca(fKa);
    const ka0 = baca(fKa0);
    const rend = baca(fRend);
    const luasM2 = fLuas.m2();
    if (luasM2 === null) ok = false;
    if (!ok) { pesanGalat(k.hasil); return; }
    const r = ubinan({ luasUbinanM2: luasUbinan, bobotKg: kg, kaPanen: ka, kaAcuan: ka0, rendemenPersen: rend, luasM2 });
    const sat = satuanData.luas.find((x) => x.kode === fLuas.satuan());
    const luasTeks = `${fmtIsian(fLuas.baca().nilai)} ${labelSatuanPendek(sat)}`;
    const luasM2Teks = sat.kode !== 'm2' ? ` (= ${fmt(luasM2)} m²)` : '';
    const isi = [
      ringkasMasukan([`ubinan ${teksUbinan}`, `${fmt(kg, 2)} kg gabah, kadar air ${fmt(ka, 1)}%`]),
      statGrid([
        { nilai: fmt(r.gkp, 2), satuan: 't/ha GKP', label: `gabah kering panen (kadar air ${fmt(ka, 1)}%)` },
        { nilai: fmt(r.gkg, 2), satuan: 't/ha GKG', label: `setara kadar air ${fmt(ka0, 1)}%`, nada: 'gold' },
        { nilai: fmt(r.beras, 2), satuan: 't/ha beras', label: `rendemen ${fmt(rend, 2)}%`, nada: 'soil' },
        { nilai: fmtMassaKg(r.produksi.gkg), satuan: 'GKG', label: `taksiran produksi ${luasTeks}`, nada: 'info' }
      ]),
      judulHasil('Rincian'),
      tabel({ kepala: ['Bentuk hasil', 't/ha', 'kg/m²', `Untuk ${luasTeks}`], baris: [
        [`GKP (kadar air ${fmt(ka, 1)}%)`, fmt(r.gkp, 2), fmt(r.gkp / 10, 3), fmtMassaKg(r.produksi.gkp)],
        [`GKG (kadar air ${fmt(ka0, 1)}%)`, fmt(r.gkg, 2), fmt(r.gkg / 10, 3), fmtMassaKg(r.produksi.gkg)],
        [`Beras (rendemen ${fmt(rend, 2)}%)`, fmt(r.beras, 2), fmt(r.beras / 10, 3), fmtMassaKg(r.produksi.beras)]
      ], angka: [1, 2, 3] })
    ];
    if (ka < ka0) isi.push(callout('note', null, 'Kadar air saat timbang lebih rendah dari acuan, sehingga bobot setara acuan sedikit lebih besar dari bobot timbang.'));
    if (luasUbinan < 2) isi.push(callout('warn', 'Petak sangat kecil', 'Ubinan yang terlalu kecil membuat galat taksiran besar. Gunakan petak 2,5 × 2,5 m atau minimal 100 rumpun.'));
    isi.push(para(`Sebagai pembanding, angka konversi nasional GKP ke GKG hasil SKGB 2018 (BPS) adalah ${fmt(KONVERSI_GKP_GKG_BPS, 2)}%; angka per provinsi berbeda. Taksiran ubinan belum dikurangi susut panen dan tercecer.`, 'calc-mini'));
    k.hasil.replaceChildren(...isi);
    url = tulisUrl(ID, { mode: m, p: m === 'ukuran' ? fmtUrl(fP.baca().nilai) : null, l: m === 'ukuran' ? fmtUrl(fL.baca().nilai) : null, n: m === 'rumpun' ? fmtUrl(fN.baca().nilai) : null, pola: m === 'rumpun' ? fPola.nilai() : null, lr: m === 'rumpun' ? fmtUrl(fLR.baca().nilai) : null, kg: fmtUrl(kg), ka: fmtUrl(ka), ka0: fmtUrl(ka0), rend: fmtUrl(rend), luas: fmtUrl(fLuas.baca().nilai), satuan: fLuas.satuan() });
  }

  pantau(k.form, hitung);
  pasangAksi(k, { getUrl: () => url });
  catatanSumber(k, 'Sumber nilai bawaan', [SUMBER.bpsUbinan, SUMBER.bpsKonversi, SUMBER.bpsKa]);
  hitung();
}
