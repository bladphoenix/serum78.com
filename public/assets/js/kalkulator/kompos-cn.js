// Kalkulator C/N kompos: hingga 6 bahan (preset bersumber, dapat disunting) → C/N campuran basis kering + saran.
import { h, kerangka, angka, pilih, barisDinamis, pantau, statGrid, tabel, judulHasil, para, daftar, callout, ringkasMasukan, pasangAksi, tulisUrl, fmtUrl, pesanGalat, catatanSumber } from './core.js?v=bd4a9823a3';
import { komposCN, saranKompos } from './rumus.js?v=bd4a9823a3';
import { fmt } from '../agro.js?v=bd4a9823a3';
import { BAWAAN, BAHAN_KOMPOS, TARGET_CN, TARGET_KA, SUMBER } from './preset.js?v=bd4a9823a3';

const ID = 'kompos-cn';
const LAIN = 'lain';
const cariBahan = (id) => BAHAN_KOMPOS.find((x) => x.id === id) || null;

export function mount(el, { params }) {
  const B = BAWAAN[ID];
  const P = (x) => params.get(x);
  const k = kerangka(el, { judul: 'Kalkulator C/N kompos', ringkas: 'Rasio karbon/nitrogen campuran bahan kompos (basis kering) dan saran agar mendekati 25–30.', ikon: 'daun' });
  const opsi = [...BAHAN_KOMPOS.map((x) => ({ value: x.id, label: x.nama })), { value: LAIN, label: 'Bahan lain — isi sendiri' }];
  const awal = (() => {
    const raw = P('b');
    if (!raw) return B.bahan.map((x) => ({ ...cariBahan(x.id), id: x.id, berat: x.berat }));
    return raw.split('~').slice(0, 6).map((s) => {
      const [id, berat, ka, c, n] = s.split(':');
      const p = cariBahan(id);
      return { id: p ? id : LAIN, berat, ka: ka ?? (p && p.ka), c: c ?? (p && p.c), n: n ?? (p && p.n) };
    });
  })();
  const daftarBahan = barisDinamis({
    maks: 6, min: 1, labelTambah: 'Tambah bahan', judulBaris: (i) => `Bahan ${i + 1}`,
    buat: (d) => {
      // Baris baru (tombol Tambah bahan) langsung berisi angka preset bahan yang terpilih.
      const id0 = d.id || BAHAN_KOMPOS[0].id;
      const p0 = cariBahan(id0);
      const fJ = pilih({ label: 'Bahan', opsi, nilai: id0, lebar: true });
      const fBerat = angka({ label: 'Berat segar', nilai: d.berat ?? '', satuan: 'kg', min: 0, wajib: false, placeholder: '0' });
      const fKa = angka({ label: 'Kadar air', nilai: d.ka ?? (p0 ? p0.ka : ''), satuan: '%', min: 0, max: 99 });
      const fC = angka({ label: 'C-organik (basis kering)', nilai: d.c ?? (p0 ? p0.c : ''), satuan: '%', min: 0, max: 100 });
      const fN = angka({ label: 'N-total (basis kering)', nilai: d.n ?? (p0 ? p0.n : ''), satuan: '%', lebihDari: 0, max: 20 });
      fJ.select.addEventListener('change', () => { const p = cariBahan(fJ.nilai()); if (p) { fKa.set(p.ka); fC.set(p.c); fN.set(p.n); } });
      const info = h('p', { class: 'hint field-lebar' });
      return { els: [fJ.el, fBerat.el, fKa.el, fC.el, fN.el, info], fJ, fBerat, fKa, fC, fN, info, fokus: () => fBerat.input.focus() };
    }
  });
  awal.forEach((d) => daftarBahan.tambah(d));
  k.form.append(daftarBahan.el);

  let url = '';
  function hitung() {
    let ok = true;
    const rows = daftarBahan.items.map((it) => {
      const baca = (f) => { const r = f.baca(); if (!r.ok) ok = false; return r.nilai; };
      const row = { id: it.fJ.nilai(), berat: baca(it.fBerat), ka: baca(it.fKa), c: baca(it.fC), n: baca(it.fN) };
      const p = cariBahan(row.id);
      const cnB = row.c && row.n ? row.c / row.n : null;
      it.info.textContent = `${cnB ? `C/N bahan ${fmt(cnB, 1)}.` : ''}${p && p.catatan ? ` ${p.catatan}.` : ''}`;
      row.nama = p ? p.nama : `Bahan ${daftarBahan.items.indexOf(it) + 1}`;
      return row;
    });
    if (!ok) { pesanGalat(k.hasil); return; }
    const c = komposCN(rows);
    if (!(c.basah > 0) || c.cn === null) { pesanGalat(k.hasil, 'Isi berat dan kadar N minimal satu bahan.'); return; }
    const sr = saranKompos(c);
    const [lo, hi] = TARGET_CN;
    const isi = [
      ringkasMasukan([rows.filter((r) => r.berat > 0).map((r) => `${r.nama} ${fmt(r.berat)} kg`).join(' + ')]),
      statGrid([
        { nilai: fmt(c.cn, 1), satuan: 'C/N', label: sr.status === 'ideal' ? `campuran — sudah dalam ${lo}–${hi}` : sr.status === 'tinggi' ? `campuran — di atas ${hi} (terlalu banyak karbon)` : `campuran — di bawah ${lo} (terlalu banyak nitrogen)`, nada: sr.status === 'ideal' ? '' : 'gold' },
        { nilai: fmt(c.ka, 1), satuan: '% air', label: `kadar air campuran (sasaran ${TARGET_KA[0]}–${TARGET_KA[1]}%)`, nada: 'info' },
        { nilai: fmt(c.basah), satuan: 'kg', label: `bobot basah (bahan kering ${fmt(c.kering, 1)} kg)`, nada: 'soil' },
        { nilai: `${fmt(c.C, 2)} / ${fmt(c.N, 3)}`, satuan: 'kg C / kg N', label: 'jumlah karbon dan nitrogen' }
      ])
    ];
    const saran = [];
    if (sr.status === 'tinggi') saran.push(`Turunkan C/N ke ${lo}–${hi} dengan menambah bahan kaya N, misalnya ${sr.cn.map((x) => `±${fmt(x.kg[0], 0)}–${fmt(x.kg[1], 0)} kg ${x.nama.toLowerCase()}`).join(' atau ')}.`);
    if (sr.status === 'rendah') saran.push(`Naikkan C/N ke ${lo}–${hi} dengan menambah bahan kaya C, misalnya ${sr.cn.map((x) => `±${fmt(x.kg[0], 0)}–${fmt(x.kg[1], 0)} kg ${x.nama.toLowerCase()}`).join(' atau ')}.`);
    if (sr.status === 'ideal') saran.push(`C/N campuran sudah dalam rentang anjuran ${lo}–${hi}.`);
    if (sr.air && sr.air.jenis === 'kering') saran.push(`Campuran terlalu kering: siram ±${fmt(sr.air.liter[0], 0)}–${fmt(sr.air.liter[1], 0)} liter air sambil diaduk sampai kadar air ${TARGET_KA[0]}–${TARGET_KA[1]}% (bila diremas terasa lembap, air tidak menetes).`);
    if (sr.air && sr.air.jenis === 'basah') saran.push(`Campuran terlalu basah (di atas ${TARGET_KA[1]}%): tambahkan bahan kering seperti jerami cacah atau serbuk gergaji, atau angin-anginkan sebelum ditumpuk.`);
    if (!sr.air) saran.push(`Kadar air campuran sudah dalam ${TARGET_KA[0]}–${TARGET_KA[1]}%.`);
    isi.push(callout(sr.status === 'ideal' && !sr.air ? 'tip' : 'note', 'Saran', daftar(saran)));
    isi.push(judulHasil('Rincian bahan (basis kering)'), tabel({
      kepala: ['Bahan', 'Berat segar (kg)', 'Bahan kering (kg)', 'C (kg)', 'N (kg)', 'C/N bahan'],
      baris: c.rinci.map((r) => [r.nama, fmt(r.berat), fmt(r.kering, 2), fmt(r.cKg, 2), fmt(r.nKg, 3), r.cn ? fmt(r.cn, 1) : '–']),
      angka: [1, 2, 3, 4, 5],
      kaki: ['Campuran', fmt(c.basah), fmt(c.kering, 2), fmt(c.C, 2), fmt(c.N, 3), fmt(c.cn, 1)]
    }));
    isi.push(para('Nilai preset adalah angka khas dari pustaka; kandungan bahan nyata bisa sangat berbeda. Bila punya hasil analisis laboratorium, sunting kadar air, C, dan N.', 'calc-mini'));
    k.hasil.replaceChildren(...isi);
    url = tulisUrl(ID, { b: rows.map((r) => [r.id, fmtUrl(r.berat), fmtUrl(r.ka), fmtUrl(r.c), fmtUrl(r.n)].join(':')).join('~') });
  }

  pantau(k.form, hitung);
  pasangAksi(k, { getUrl: () => url });
  catatanSumber(k, 'Sumber preset bahan', [SUMBER.dobermann, SUMBER.isroi, SUMBER.wu, SUMBER.cornellCn, SUMBER.cornellKa, SUMBER.cornellAppB, SUMBER.cornellTab6, SUMBER.lu, SUMBER.humanure, SUMBER.nebguide, SUMBER.keng, SUMBER.faoKompos]);
  hitung();
}
