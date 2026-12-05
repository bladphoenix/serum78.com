// Kalkulator kadar air: bobot setelah dikeringkan/dibasahkan dan kadar air dari bobot basah & kering.
import { kerangka, angka, segmen, grid, pantau, statGrid, ringkasMasukan, pasangAksi, tulisUrl, fmtUrl, pesanGalat, catatanSumber, judulHasil, callout, para, tabel } from './core.js?v=bd4a9823a3';
import { keringkan, kadarAirDariBobot } from './rumus.js?v=bd4a9823a3';
import { koreksiKadarAir, fmt } from '../agro.js?v=bd4a9823a3';
import { BAWAAN, KA_ACUAN_GKG, KA_MAKS_GKP } from './preset.js?v=bd4a9823a3';

const ID = 'kadar-air';
const SATUAN = [{ value: 'kg', label: 'kg' }, { value: 'g', label: 'g' }, { value: 'kw', label: 'kuintal' }, { value: 't', label: 'ton' }];

export function mount(el, { params }) {
  const B = BAWAAN[ID];
  const P = (x) => params.get(x);
  const sat0 = SATUAN.some((x) => x.value === P('sat')) ? P('sat') : 'kg';
  const k = kerangka(el, { judul: 'Kalkulator kadar air & susut bobot', ringkas: 'Bobot setelah dijemur/dikeringkan, susut, atau kadar air dari bobot basah dan kering.', ikon: 'panen' });

  const mode = segmen({ label: 'Yang ingin dihitung', opsi: [{ value: 'koreksi', label: 'Bobot setelah dikeringkan' }, { value: 'ka', label: 'Kadar air dari bobot' }], nilai: P('mode') === 'ka' ? 'ka' : B.mode });
  const fBobot = angka({ label: 'Bobot awal', nilai: P('bobot') ?? B.bobot, unitOpsi: SATUAN, unitNilai: sat0, unitLabel: 'Satuan bobot', lebihDari: 0, hint: 'Bobot bahan saat ditimbang.' });
  const fKa1 = angka({ label: 'Kadar air awal', nilai: P('ka1') ?? B.kaAwal, satuan: '%', min: 0, max: 99.9, hint: 'Hasil alat ukur kadar air (moisture meter), basis basah.' });
  const fKa2 = angka({ label: 'Kadar air target', nilai: P('ka2') ?? B.kaAkhir, satuan: '%', min: 0, max: 99.9, hint: `Contoh: gabah kering giling (GKG) ${KA_ACUAN_GKG}%.` });
  const gKoreksi = grid(fBobot.el, fKa1.el, fKa2.el);

  const fBasah = angka({ label: 'Bobot basah (sebelum dikeringkan)', nilai: P('basah') ?? B.basah, satuan: 'g', lebihDari: 0, hint: 'Timbang contoh bahan, misalnya 100 g.' });
  const fKering = angka({ label: 'Bobot kering (setelah dioven/dijemur sampai tetap)', nilai: P('kering') ?? B.kering, satuan: 'g', lebihDari: 0 });
  const gKa = grid(fBasah.el, fKering.el);
  k.form.append(mode.el, gKoreksi, gKa);

  let url = '';
  const aturMode = () => { const m = mode.nilai(); gKoreksi.hidden = m !== 'koreksi'; gKa.hidden = m !== 'ka'; };

  function hitung() {
    aturMode();
    const m = mode.nilai();
    if (m === 'koreksi') {
      const b = fBobot.baca();
      const a1 = fKa1.baca();
      const a2 = fKa2.baca();
      if (!b.ok || !a1.ok || !a2.ok) { pesanGalat(k.hasil); return; }
      const sat = fBobot.satuan();
      const labelSat = SATUAN.find((x) => x.value === sat).label;
      const r = keringkan({ bobot: b.nilai, kaAwal: a1.nilai, kaAkhir: a2.nilai });
      const naik = a2.nilai > a1.nilai;
      const isi = [
        ringkasMasukan([`${fmt(b.nilai, 2)} ${labelSat}`, `kadar air ${fmt(a1.nilai, 2)}% → ${fmt(a2.nilai, 2)}%`]),
        statGrid([
          { nilai: fmt(r.akhir, 2), satuan: labelSat, label: `bobot pada kadar air ${fmt(a2.nilai, 2)}%` },
          { nilai: fmt(Math.abs(r.susut), 2), satuan: labelSat, label: naik ? 'pertambahan bobot (air)' : 'susut bobot (air yang menguap)', nada: 'soil' },
          { nilai: fmt(Math.abs(r.susutPersen), 2), satuan: '%', label: naik ? 'pertambahan dari bobot awal' : 'susut dari bobot awal', nada: 'gold' },
          { nilai: fmt(r.bahanKering, 2), satuan: labelSat, label: 'bahan kering mutlak (tetap)', nada: 'info' }
        ])
      ];
      if (naik) isi.push(callout('note', 'Kadar air target lebih tinggi', 'Bobot bertambah karena bahan menyerap air. Rumus yang sama dipakai untuk menyetarakan bobot ke kadar air acuan.'));
      const daftarKa = [...new Set([a1.nilai, KA_MAKS_GKP, 20, 18, 16, KA_ACUAN_GKG, 12].filter((x) => x <= a1.nilai))].sort((x, y) => y - x).slice(0, 7);
      if (daftarKa.length > 1) {
        isi.push(judulHasil('Bobot pada beberapa kadar air'), tabel({ kepala: ['Kadar air', `Bobot (${labelSat})`, `Susut (${labelSat})`], baris: daftarKa.map((x) => { const w = koreksiKadarAir(b.nilai, a1.nilai, x); return [`${fmt(x, 2)}%`, fmt(w, 2), fmt(b.nilai - w, 2)]; }), angka: [1, 2] }));
      }
      k.hasil.replaceChildren(...isi);
      url = tulisUrl(ID, { mode: 'koreksi', bobot: fmtUrl(b.nilai), sat, ka1: fmtUrl(a1.nilai), ka2: fmtUrl(a2.nilai) });
    } else {
      const bb = fBasah.baca();
      const bk = fKering.baca();
      if (!bb.ok || !bk.ok) { pesanGalat(k.hasil); return; }
      if (bk.nilai > bb.nilai) { fKering.galat('Bobot kering tidak boleh lebih besar dari bobot basah.'); pesanGalat(k.hasil); return; }
      const r = kadarAirDariBobot({ basah: bb.nilai, kering: bk.nilai });
      k.hasil.replaceChildren(
        ringkasMasukan([`basah ${fmt(bb.nilai, 2)} g`, `kering ${fmt(bk.nilai, 2)} g`]),
        statGrid([
          { nilai: fmt(r.kaBasah, 2), satuan: '%', label: 'kadar air basis basah (yang dipakai untuk gabah & hasil panen)' },
          { nilai: fmt(r.kaKering, 2), satuan: '%', label: 'kadar air basis kering', nada: 'info' },
          { nilai: fmt(r.air, 2), satuan: 'g', label: 'air yang hilang', nada: 'soil' }
        ]),
        para('Basis basah = air ÷ bobot basah × 100. Basis kering = air ÷ bobot kering × 100. Alat ukur kadar air gabah dan standar mutu memakai basis basah.', 'calc-mini')
      );
      url = tulisUrl(ID, { mode: 'ka', basah: fmtUrl(bb.nilai), kering: fmtUrl(bk.nilai) });
    }
  }

  pantau(k.form, hitung);
  pasangAksi(k, { getUrl: () => url });
  catatanSumber(k, 'Acuan', [`kadar air GKP umumnya sekitar ${KA_MAKS_GKP}% dan GKG sekitar ${KA_ACUAN_GKG}% (BPS, SKGB 2018, mengacu Inpres No. 5/2015)`, 'HPP GKP di petani Rp6.500/kg sejak 15 Januari 2025, untuk semua kualitas sejak Kepbadan No. 14/2025 — periksa aturan terbaru Badan Pangan Nasional']);
  hitung();
}
