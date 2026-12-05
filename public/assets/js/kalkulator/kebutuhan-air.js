// Kalkulator kebutuhan air tanaman: ETc = Kc × ETo, kebutuhan harian/mingguan, dan per tanaman (irigasi tetes).
import { kerangka, angka, pilih, grid, kelompok, bidangLuas, pantau, statGrid, tabel, judulHasil, para, callout, ringkasMasukan, pasangAksi, tulisUrl, fmtUrl, fmtIsian, pesanGalat, catatanSumber, muatSatuan, labelSatuanPendek } from './core.js?v=bd4a9823a3';
import { kebutuhanAir, nilaiKc, fmtLiter } from './rumus.js?v=bd4a9823a3';
import { fmt, fmtRentang, rentang } from '../agro.js?v=bd4a9823a3';
import { BAWAAN, KC_FAO56, FASE_KC, ETO_KHAS, EFISIENSI_IRIGASI, SUMBER } from './preset.js?v=bd4a9823a3';

const ID = 'kebutuhan-air';
const KUSTOM = 'kustom';

const teksKc = (v) => (Array.isArray(v) ? fmtRentang(v, 2, 2) : fmt(v, 2, 2));

export async function mount(el, { params }) {
  const B = BAWAAN[ID];
  const P = (x) => params.get(x);
  const k = kerangka(el, { judul: 'Kalkulator kebutuhan air tanaman', ringkas: 'Evapotranspirasi tanaman (ETc), kebutuhan air harian dan mingguan, serta liter per tanaman untuk irigasi tetes.', ikon: 'air' });
  const satuanData = await muatSatuan();

  const t0 = KC_FAO56.some((x) => x.id === P('t')) || P('t') === KUSTOM ? P('t') : B.tanaman;
  const f0 = FASE_KC.some((x) => x.id === P('fase')) ? P('fase') : B.fase;
  const fTan = pilih({ label: 'Tanaman (Kc FAO-56)', opsi: [...KC_FAO56.map((x) => ({ value: x.id, label: x.nama })), { value: KUSTOM, label: 'Lainnya — isi Kc sendiri' }], nilai: t0 });
  const fFase = pilih({ label: 'Fase pertumbuhan', opsi: FASE_KC.map((x) => ({ value: x.id, label: x.nama })), nilai: f0 });
  const fKc = angka({ label: 'Koefisien tanaman (Kc)', nilai: P('kc') ?? B.kc, lebihDari: 0, max: 2, hint: '' });
  const fEto = angka({ label: 'Evapotranspirasi acuan (ETo)', nilai: P('eto') ?? B.eto, satuan: 'mm/hari', lebihDari: 0, max: 15, hint: `Umumnya ${ETO_KHAS.min}–${ETO_KHAS.max} mm/hari di Indonesia: lebih rendah di dataran tinggi sejuk atau saat mendung, lebih tinggi di dataran rendah panas.` });
  const fLuas = bidangLuas({ label: 'Luas lahan', nilai: P('luas') ?? B.luas, satuanNilai: P('satuan') || B.satuan }, satuanData.luas);
  const m0 = EFISIENSI_IRIGASI.some((x) => x.id === P('ia')) || P('ia') === KUSTOM ? P('ia') : 'permukaan';
  const fMetode = pilih({ label: 'Cara irigasi', opsi: [...EFISIENSI_IRIGASI.map((x) => ({ value: x.id, label: `${x.nama} — ${x.persen}%` })), { value: KUSTOM, label: 'Isi efisiensi sendiri' }], nilai: m0 });
  const fEf = angka({ label: 'Efisiensi irigasi', nilai: P('ef') ?? B.efisiensi, satuan: '%', min: 10, max: 100, hint: 'Bagian air yang benar-benar sampai ke akar.' });
  const fA = angka({ label: 'Jarak antarbaris (opsional)', nilai: P('a') ?? B.jarakA, satuan: 'cm', wajib: false, lebihDari: 0 });
  const fB = angka({ label: 'Jarak dalam baris (opsional)', nilai: P('b') ?? B.jarakB, satuan: 'cm', wajib: false, lebihDari: 0, hint: 'Untuk menghitung liter per tanaman.' });
  k.form.append(
    kelompok('Tanaman & iklim', grid(fTan.el, fFase.el, fKc.el, fEto.el)),
    kelompok('Lahan & irigasi', grid(fLuas.el, fMetode.el, fEf.el, fA.el, fB.el))
  );

  const preset = () => KC_FAO56.find((x) => x.id === fTan.nilai()) || null;
  const isiKc = () => {
    const p = preset();
    const f = FASE_KC.find((x) => x.id === fFase.nilai());
    if (p && f) fKc.set(nilaiKc(p, f.kunci));
  };
  const hintKc = () => {
    const p = preset();
    fKc.setHint(p ? `FAO-56: awal ${teksKc(p.ini)}${p.iniKelompok ? ' (nilai kelompok)' : ''} · tengah ${teksKc(p.tengah)} · akhir ${teksKc(p.akhir)}. Rentang dipakai nilai tengahnya.` : 'Isi Kc dari pustaka untuk tanaman dan fase Anda.');
  };
  if (!P('kc')) isiKc();
  fTan.select.addEventListener('change', isiKc);
  fFase.select.addEventListener('change', isiKc);
  fMetode.select.addEventListener('change', () => { const m = EFISIENSI_IRIGASI.find((x) => x.id === fMetode.nilai()); if (m) fEf.set(m.persen); });

  let url = '';
  function hitung() {
    hintKc();
    fFase.el.hidden = fTan.nilai() === KUSTOM;
    let ok = true;
    const baca = (f) => { const r = f.baca(); if (!r.ok) ok = false; return r.nilai; };
    const kc = baca(fKc);
    const eto = baca(fEto);
    const ef = baca(fEf);
    const a = baca(fA);
    const b = baca(fB);
    const luasM2 = fLuas.m2();
    if (luasM2 === null) ok = false;
    if (!ok) { pesanGalat(k.hasil); return; }
    const luasTanaman = a && b ? a * b / 10000 : null;
    const r = kebutuhanAir({ eto, kc, luasM2, efisiensiPersen: ef, luasPerTanamanM2: luasTanaman });
    const sat = satuanData.luas.find((x) => x.kode === fLuas.satuan());
    const luasTeks = `${fmtIsian(fLuas.baca().nilai)} ${labelSatuanPendek(sat)}`;
    const luasM2Teks = sat.kode !== 'm2' ? ` (= ${fmt(luasM2)} m²)` : '';
    const p = preset();
    const isi = [
      ringkasMasukan([p ? p.nama : 'Tanaman lain', p ? `fase ${fFase.nilai()}` : null, `Kc ${fmt(kc, 2)}`, `ETo ${fmt(eto, 2)} mm/hari`, `luas ${luasTeks}${luasM2Teks}`, `efisiensi ${fmt(ef)}%`]),
      statGrid([
        { nilai: fmt(r.etc, 2), satuan: 'mm/hari', label: 'ETc = Kc × ETo (neto, setara liter per m² per hari)' },
        { nilai: fmtLiter(r.brutoHarianL), satuan: 'per hari', label: `air yang perlu diberikan (efisiensi ${fmt(ef)}%)`, nada: 'info' },
        { nilai: fmtLiter(r.brutoMingguanL), satuan: 'per minggu', label: 'air yang perlu diberikan', nada: 'gold' },
        r.perTanaman ? { nilai: fmt(r.perTanaman.brutoL, 2), satuan: 'L/tanaman/hari', label: `untuk jarak ${fmt(a)} × ${fmt(b)} cm (neto ${fmt(r.perTanaman.netL, 2)} L)`, nada: 'soil' } : null
      ]),
      tabel({ kepala: ['Uraian', 'Per hari', 'Per minggu'], baris: [
        ['Neto (diserap tanaman)', fmtLiter(r.netHarianL), fmtLiter(r.netMingguanL)],
        [`Bruto (dibagi efisiensi ${fmt(ef)}%)`, fmtLiter(r.brutoHarianL), fmtLiter(r.brutoMingguanL)],
        r.perTanaman ? ['Per tanaman (bruto)', `${fmt(r.perTanaman.brutoL, 2)} L`, `${fmt(r.perTanaman.brutoL * 7, 2)} L`] : null
      ].filter(Boolean), angka: [1, 2] })
    ];
    if (p) {
      const baris = FASE_KC.map((f) => {
        const kcR = rentang(p[f.kunci]);
        const etcR = [kcR[0] * eto, kcR[1] * eto].sort((x, y) => x - y);
        const air = etcR.map((x) => x * luasM2 / (ef / 100));
        return [f.nama.split(' (')[0], teksKc(p[f.kunci]), fmtRentang(etcR, 2), `${fmtRentang(air, 0)} L`];
      });
      isi.push(judulHasil(`Kebutuhan per fase — ${p.nama}`), tabel({ kepala: ['Fase', 'Kc FAO-56', 'ETc (mm/hari)', `Air bruto per hari (${luasTeks})`], baris, angka: [1, 2, 3] }));
    }
    if (fTan.nilai() === 'padi') isi.push(callout('note', 'Padi sawah', 'Kebutuhan air sawah juga mencakup perkolasi, rembesan, dan penggenangan saat pengolahan tanah. Angka di sini hanya evapotranspirasi tanaman.'));
    isi.push(para('Kurangi kebutuhan dengan hujan efektif bila turun hujan. Kc FAO-56 berlaku untuk iklim standar (kelembapan minimum ±45%, angin ±2 m/detik); di daerah sangat lembap nilai Kc tengah dan akhir sedikit lebih rendah.', 'calc-mini'));
    k.hasil.replaceChildren(...isi);
    url = tulisUrl(ID, { t: fTan.nilai(), fase: fTan.nilai() === KUSTOM ? null : fFase.nilai(), kc: fmtUrl(kc), eto: fmtUrl(eto), luas: fmtUrl(fLuas.baca().nilai), satuan: fLuas.satuan(), ia: fMetode.nilai(), ef: fmtUrl(ef), a: a ? fmtUrl(a) : null, b: b ? fmtUrl(b) : null });
  }

  pantau(k.form, hitung);
  pasangAksi(k, { getUrl: () => url });
  catatanSumber(k, 'Sumber nilai bawaan', [SUMBER.fao56, SUMBER.faoEto, SUMBER.etoBantul, SUMBER.faoEa]);
  hitung();
}
