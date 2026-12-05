// Uji src/assets/js/kesuburan.js (status kesuburan tanah metode PPT 1995) dan contoh halaman status-kesuburan-tanah.
// Aturan uji milik kalkulator: fixtures/status-kesuburan-uji.json (BUKAN data resmi); kriteria uji: fixtures/kriteria-uji.json.
// Uji kelengkapan berkas resmi src/data/kriteria/status-kesuburan-ppt.json (tim data) hanya berjalan bila berkas itu ada.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LABEL_STATUS, LABEL_KLASTER, PARAMETER_BAWAAN, kelasParameter, statusKesuburan, klasterDariStatus, periksaAturan, cariKriteria } from '../../kesuburan.js';
import { BAWAAN } from '../preset.js';
import { fmt } from '../../agro.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '..', '..', '..', '..', '..');
const bacaJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, ''));
const KR = bacaJson(path.join(DIR, 'fixtures', 'kriteria-uji.json'));
const ATURAN = bacaJson(path.join(DIR, 'fixtures', 'status-kesuburan-uji.json'));
const KRITERIA_HIDUP = bacaJson(path.join(ROOT, 'src', 'data', 'kriteria', 'kriteria-tanah.json'));
const BERKAS_RESMI = path.join(ROOT, 'src', 'data', 'kriteria', 'status-kesuburan-ppt.json');
const ADA_RESMI = fs.existsSync(BERKAS_RESMI);
const salin = (o) => JSON.parse(JSON.stringify(o));
const nilai = (ktk, kb, p, k, c) => ({ ktk, kb, p2o5_hcl: p, k2o_hcl: k, c_organik: c });

test('LABEL_STATUS, LABEL_KLASTER, dan klasterDariStatus', () => {
  assert.deepEqual(Object.keys(LABEL_STATUS), ['sangat-tinggi', 'tinggi', 'sedang', 'rendah', 'sangat-rendah']);
  assert.equal(LABEL_STATUS['sangat-rendah'], 'Sangat rendah');
  assert.deepEqual(Object.keys(LABEL_KLASTER), ['A', 'B', 'C']);
  assert.equal(klasterDariStatus('sangat-tinggi'), 'A');
  assert.equal(klasterDariStatus('tinggi'), 'A');
  assert.equal(klasterDariStatus('sedang'), 'B');
  assert.equal(klasterDariStatus('rendah'), 'C');
  assert.equal(klasterDariStatus('sangat-rendah'), 'C');
  for (const x of [null, undefined, '', 'Tinggi', 'A', 'tidak-dikenal', 3]) assert.equal(klasterDariStatus(x), null, String(x));
});

test('kelasParameter: nilai tepat di batas kelas', () => {
  const c = (v) => kelasParameter(KR, 'c_organik', v);
  assert.equal(c(0), 'Sangat rendah');
  assert.equal(c(0.999), 'Sangat rendah');
  assert.equal(c(1), 'Rendah');
  assert.equal(c(2), 'Rendah');
  assert.equal(c(2.001), 'Sedang');
  assert.equal(c(3), 'Sedang');
  assert.equal(c(3.001), 'Tinggi');
  assert.equal(c(5), 'Tinggi');
  assert.equal(c(5.001), 'Sangat tinggi');
  assert.equal(c(58), 'Sangat tinggi');
  const ktk = (v) => kelasParameter(KR, 'ktk', v);
  assert.deepEqual([4.99, 5, 16.49, 16.5, 24.49, 24.5, 40.49, 40.5].map(ktk),
    ['Sangat rendah', 'Rendah', 'Rendah', 'Sedang', 'Sedang', 'Tinggi', 'Tinggi', 'Sangat tinggi']);
  const kb = (v) => kelasParameter(KR, 'kb', v);
  assert.deepEqual([19.99, 20, 40.49, 40.5, 60.49, 60.5, 80.49, 80.5, 100].map(kb),
    ['Sangat rendah', 'Rendah', 'Rendah', 'Sedang', 'Sedang', 'Tinggi', 'Tinggi', 'Sangat tinggi', 'Sangat tinggi']);
  assert.equal(kelasParameter(KR, 'ph_h2o', 6), 'Agak masam');
});

test('kelasParameter: nilai di celah antarbatas masuk kelas yang min-nya ≤ nilai (kelas bawah)', () => {
  const c = (v) => kelasParameter(KR, 'c_organik', v);
  assert.equal(c(0.9995), 'Sangat rendah');
  assert.equal(c(2.0005), 'Rendah');
  assert.equal(c(3.0004), 'Sedang');
  assert.equal(c(5.0009), 'Tinggi');
  const ktk = (v) => kelasParameter(KR, 'ktk', v);
  assert.deepEqual([4.995, 16.495, 24.499, 40.499].map(ktk), ['Sangat rendah', 'Rendah', 'Sedang', 'Tinggi']);
  assert.equal(kelasParameter(KR, 'p2o5_hcl', 14.995), 'Sangat rendah');
  assert.equal(kelasParameter(KR, 'k2o_hcl', 20.499), 'Rendah');
  assert.equal(kelasParameter(KR, 'ph_h2o', 4.495), 'Sangat masam');
  assert.equal(kelasParameter(KR, 'ph_h2o', 5.545), 'Masam');
  // Contoh spesifikasi pada kriteria hidup: C-organik 0,9995 belum mencapai min 1,0 kelas Rendah.
  assert.equal(kelasParameter(KRITERIA_HIDUP, 'c_organik', 0.9995), 'Sangat rendah');
});

test('kelasParameter: masukan tidak sah, kelas berbatas bawah, dan kriteria tanpa min', () => {
  for (const v of [null, undefined, '', '   ', NaN, Infinity, -Infinity, 'abc', '12,5', true, {}]) assert.equal(kelasParameter(KR, 'ktk', v), null, String(v));
  assert.equal(kelasParameter(KR, 'ktk', '12.5'), 'Rendah');
  assert.equal(kelasParameter(KR, 'ktk', ' 30 '), 'Tinggi');
  assert.equal(kelasParameter(KR, 'tidak_ada', 10), null);
  assert.equal(kelasParameter(null, 'ktk', 10), null);
  assert.equal(kelasParameter(KR.parameter, 'ktk', 10), 'Rendah', 'kriteria boleh berupa array parameter');
  const a = (v) => kelasParameter(KR, 'uji_min_awal', v);
  assert.equal(a(-1), null, 'di bawah min kelas terendah');
  assert.deepEqual([0, 10, 10.2, 10.5, 99].map(a), ['A', 'A', 'A', 'B', 'B']);
  const b = (v) => kelasParameter(KR, 'uji_tanpa_min', v);
  assert.deepEqual([-3, 5, 5.01, 10, 10.01].map(b), ['Rendah', 'Rendah', 'Sedang', 'Sedang', 'Tinggi']);
});

test('statusKesuburan: contoh baris tabel PPT (fixture aturan)', () => {
  const kasus = [
    { v: nilai(30, 70, 45, 45, 2.5), no: 1, status: 'tinggi', kelas: { ktk: 'T', kb: 'T', p2o5: 'T', k2o: 'T', c_organik: 'S' }, jumlah: { T: 2, S: 1, R: 0 } },
    { v: nilai(30, 70, 45, 45, 0.8), no: 2, status: 'sedang', jumlah: { T: 2, S: 0, R: 1 } },
    { v: nilai(30, 70, 45, 30, 1.5), no: 5, status: 'sedang', jumlah: { T: 1, S: 1, R: 1 } },
    { v: nilai(30, 70, 10, 5, 0.5), no: 7, status: 'rendah', jumlah: { T: 0, S: 0, R: 3 } },
    { v: nilai(30, 50, 10, 30, 4), no: 11, status: 'rendah', jumlah: { T: 1, S: 1, R: 1 } },
    { v: nilai(20, 30, 70, 70, 6), no: 21, status: 'sedang', jumlah: { T: 3, S: 0, R: 0 } },
    { v: nilai(10, 15, 70, 70, 6), no: 29, status: 'rendah' },
    { v: nilai(3, 90, 70, 70, 6), no: 30, status: 'sangat-rendah', kelas: { ktk: 'SR', kb: 'T', p2o5: 'T', k2o: 'T', c_organik: 'T' } }
  ];
  for (const x of kasus) {
    const r = statusKesuburan(x.v, KR, ATURAN);
    const nama = `baris ${x.no}: ${JSON.stringify(x.v)}`;
    assert.equal(r.status, x.status, nama);
    assert.equal(r.alasan, null, nama);
    assert.deepEqual(r.kurang, [], nama);
    assert.equal(r.aturan.no, x.no, nama);
    assert.equal(r.aturan.teks, ATURAN.aturan.find((a) => a.no === x.no).teks, nama);
    if (x.kelas) assert.deepEqual(r.kelas, x.kelas, nama);
    if (x.jumlah) assert.deepEqual(r.jumlah, x.jumlah, nama);
  }
  const r30 = statusKesuburan(nilai(3, 90, 70, 70, 6), KR, ATURAN);
  assert.equal(r30.label.ktk, 'Sangat rendah');
  assert.equal(r30.label.kb, 'Sangat tinggi');
  assert.equal(klasterDariStatus(r30.status), 'C');
  assert.equal(klasterDariStatus(statusKesuburan(nilai(30, 70, 45, 45, 2.5), KR, ATURAN).status), 'A');
});

test('statusKesuburan: parameter kurang, kunci id parameter, dan nilai teks', () => {
  const r = statusKesuburan({ ktk: 30, p2o5_hcl: 45, k2o_hcl: 45, c_organik: 2.5 }, KR, ATURAN);
  assert.equal(r.status, null);
  assert.equal(r.alasan, 'kurang');
  assert.deepEqual(r.kurang, ['kb']);
  assert.equal(r.aturan, null);
  assert.equal(r.jumlah, null);
  assert.deepEqual(r.kelas, { ktk: 'T', p2o5: 'T', k2o: 'T', c_organik: 'S' });
  assert.equal(r.label.c_organik, 'Sedang');
  assert.deepEqual(statusKesuburan({ ktk: '', kb: null, c_organik: 2 }, KR, ATURAN).kurang, ['ktk', 'kb', 'p2o5', 'k2o']);
  assert.deepEqual(statusKesuburan(null, KR, ATURAN).kurang, ['ktk', 'kb', 'p2o5', 'k2o', 'c_organik']);
  // Kriteria tanpa parameter KB → KB tidak bisa dikelaskan → kurang.
  assert.deepEqual(statusKesuburan(nilai(30, 70, 45, 45, 2.5), { parameter: KR.parameter.filter((p) => p.id !== 'kb') }, ATURAN).kurang, ['kb']);
  // Kunci id parameter aturan (p2o5, k2o) dan teks angka berformat JS juga diterima.
  const r2 = statusKesuburan({ ktk: '30', kb: '70', p2o5: 45, k2o: '45', c_organik: '2.5' }, KR, ATURAN);
  assert.equal(r2.status, 'tinggi');
  assert.deepEqual(r2.rincian.map((x) => x.id), ['ktk', 'kb', 'p2o5', 'k2o', 'c_organik']);
  assert.deepEqual(r2.rincian[2], { id: 'p2o5', kriteria: 'p2o5_hcl', label: 'P₂O₅ HCl 25%', nilai: 45, kelas: 'T', kelasLabel: 'Tinggi' });
});

test('statusKesuburan: tanpa aturan, kelas tetap dihitung dengan parameter bawaan', () => {
  const r = statusKesuburan(nilai(3, 70, 45, 45, 2.5), KR, null);
  assert.equal(r.status, null);
  assert.equal(r.alasan, 'tanpa-aturan');
  assert.equal(r.kelas.ktk, 'SR');
  assert.deepEqual(r.jumlah, { T: 2, S: 1, R: 0 });
  assert.deepEqual(r.rincian.map((x) => x.label), PARAMETER_BAWAAN.map((p) => p.label));
  assert.equal(statusKesuburan(nilai(30, 70, 45, 45, 2.5), KR, { aturan: 'bukan array' }).alasan, 'tanpa-aturan');
});

test('statusKesuburan: tidak ada baris cocok, status tidak dikenal, dan urutan baris', () => {
  const satu = { ...salin(ATURAN), aturan: ATURAN.aturan.filter((a) => a.no === 1) };
  const r = statusKesuburan(nilai(30, 70, 10, 5, 0.5), KR, satu);
  assert.equal(r.status, null);
  assert.equal(r.alasan, 'tidak-cocok');
  assert.deepEqual(r.jumlah, { T: 0, S: 0, R: 3 });
  const salah = salin(ATURAN);
  salah.aturan[0].status = 'luar-biasa';
  const r2 = statusKesuburan(nilai(30, 70, 45, 45, 2.5), KR, salah);
  assert.equal(r2.status, null);
  assert.equal(r2.alasan, 'status-tidak-dikenal');
  assert.equal(r2.aturan.no, 1);
  // Baris pertama yang cocok menentukan status.
  const urut = salin(ATURAN);
  urut.aturan.unshift({ no: 0, ktk: '*', kb: '*', syarat: {}, status: 'sedang', teks: 'semua' });
  const r3 = statusKesuburan(nilai(30, 70, 45, 45, 2.5), KR, urut);
  assert.equal(r3.status, 'sedang');
  assert.equal(r3.aturan.no, 0);
  // Tanpa ktk_sangat_rendah, KTK sangat rendah diringkas lewat kelas_ringkas (R).
  const tanpaSR = salin(ATURAN);
  delete tanpaSR.ktk_sangat_rendah;
  const r4 = statusKesuburan(nilai(3, 15, 10, 5, 0.5), KR, tanpaSR);
  assert.equal(r4.kelas.ktk, 'R');
  assert.equal(r4.status, 'rendah');
  assert.equal(r4.aturan.no, 29);
});

test('periksaAturan: fixture lengkap tanpa galat dan peringatan', () => {
  const p = periksaAturan(ATURAN);
  assert.deepEqual(p.galat, []);
  assert.deepEqual(p.peringatan, []);
  assert.equal(p.kombinasi, 4 * 3 * 27);
});

test('periksaAturan: mendeteksi kombinasi tak tercakup, kunci/kode/status salah, dan baris mati', () => {
  const bolong = salin(ATURAN);
  bolong.aturan = bolong.aturan.filter((a) => a.no !== 7);
  const p1 = periksaAturan(bolong);
  assert.equal(p1.galat.length, 4, p1.galat.join('\n'));
  assert.ok(p1.galat.every((g) => g.includes('KTK T, KB T') && g.includes('tidak tercakup')));
  const typo = salin(ATURAN);
  typo.aturan[0].syarat = { min_t: 2 };
  assert.ok(periksaAturan(typo).galat.some((g) => g.includes('kunci syarat "min_t"')));
  const kode = salin(ATURAN);
  kode.aturan[1].kb = 'X';
  assert.ok(periksaAturan(kode).galat.some((g) => g.includes('kb "X" tidak dikenal')));
  const status = salin(ATURAN);
  status.aturan[2].status = 'Tinggi';
  assert.ok(periksaAturan(status).galat.some((g) => g.includes('status "Tinggi" tidak dikenal')));
  // "Kombinasi lain" T/S dipindah ke depan baris spesifiknya → baris 8–10 tidak pernah terpakai.
  const mati = salin(ATURAN);
  const i = mati.aturan.findIndex((a) => a.no === 11);
  const [lain] = mati.aturan.splice(i, 1);
  mati.aturan.splice(mati.aturan.findIndex((a) => a.no === 8), 0, lain);
  const p2 = periksaAturan(mati);
  assert.deepEqual(p2.galat, []);
  for (const no of [8, 9, 10]) assert.ok(p2.peringatan.some((w) => w.startsWith(`baris no ${no} `) && w.includes('tidak pernah terpakai')), `baris ${no}`);
  assert.ok(p2.peringatan.some((w) => w.includes('tumpang tindih')));
  assert.deepEqual(periksaAturan({}).galat, ['"aturan" kosong atau bukan array']);
});

test('kelengkapan berkas resmi status-kesuburan-ppt.json (tim data)', { skip: ADA_RESMI ? false : 'src/data/kriteria/status-kesuburan-ppt.json belum ada' }, (t) => {
  const resmi = bacaJson(BERKAS_RESMI);
  const p = periksaAturan(resmi);
  for (const w of p.peringatan) t.diagnostic(`peringatan: ${w}`);
  assert.deepEqual(p.galat, [], `berkas resmi tidak lengkap/tidak sah:\n${p.galat.join('\n')}`);
  // Setiap parameter aturan ada di kriteria-tanah.json, dan setiap label kelasnya tercakup kelas_ringkas.
  const daftar = Array.isArray(resmi.parameter) && resmi.parameter.length ? resmi.parameter : PARAMETER_BAWAAN;
  for (const par of daftar) {
    const kr = cariKriteria(KRITERIA_HIDUP, par.kriteria);
    assert.ok(kr, `parameter ${par.id}: kriteria "${par.kriteria}" tidak ada di kriteria-tanah.json`);
    for (const kl of kr.kelas) {
      const srKtk = par.id === 'ktk' && kl.label === 'Sangat rendah' && resmi.ktk_sangat_rendah;
      assert.ok(srKtk || Object.prototype.hasOwnProperty.call(resmi.kelas_ringkas || {}, kl.label), `kelas_ringkas tidak memuat label "${kl.label}" (${par.id})`);
    }
  }
  // Ujung ke ujung: satu nilai wakil per kelas untuk setiap parameter → setiap kombinasi mendapat status.
  const wakil = daftar.map((par) => cariKriteria(KRITERIA_HIDUP, par.kriteria).kelas.map((k) => k.min ?? k.max ?? 0));
  let n = 0;
  const jalan = (i, v) => {
    if (i === daftar.length) {
      const r = statusKesuburan(v, KRITERIA_HIDUP, resmi);
      assert.ok(r.status, `tanpa status (${r.alasan}): ${JSON.stringify(v)}`);
      n++;
      return;
    }
    for (const x of wakil[i]) jalan(i + 1, { ...v, [daftar[i].kriteria]: x });
  };
  jalan(0, {});
  assert.equal(n, wakil.reduce((s, w) => s * w.length, 1));
  t.diagnostic(`${p.kombinasi} kombinasi kode dan ${n} kombinasi nilai diperiksa`);
});

test('contoh penilaian pustaka di berkas resmi (kunci "contoh") cocok dengan statusKesuburan', { skip: ADA_RESMI ? false : 'src/data/kriteria/status-kesuburan-ppt.json belum ada' }, (t) => {
  const resmi = bacaJson(BERKAS_RESMI);
  const contoh = Array.isArray(resmi.contoh) ? resmi.contoh : [];
  if (!contoh.length) { t.skip('berkas resmi tidak memuat "contoh"'); return; }
  const daftar = Array.isArray(resmi.parameter) && resmi.parameter.length ? resmi.parameter : PARAMETER_BAWAAN;
  for (const c of contoh) {
    // Nilai wakil untuk label kelas tiap parameter: batas bawah kelas itu (atau batas atasnya untuk kelas terendah).
    const v = {};
    for (const par of daftar) {
      const k = cariKriteria(KRITERIA_HIDUP, par.kriteria).kelas.find((x) => x.label === c.kelas[par.id]);
      assert.ok(k, `${c.lokasi}: label "${c.kelas[par.id]}" untuk ${par.id} tidak ada di kriteria`);
      v[par.kriteria] = k.min ?? k.max ?? 0;
    }
    const r = statusKesuburan(v, KRITERIA_HIDUP, resmi);
    assert.equal(r.status, c.status, `${c.sumber} ${c.lokasi}`);
    if (c.aturan !== undefined) assert.equal(r.aturan.no, c.aturan, `${c.sumber} ${c.lokasi}: nomor aturan`);
  }
  t.diagnostic(`${contoh.length} contoh pustaka cocok`);
});

// ------------------------------------------------------------------ uji tambahan reviu (2026-11-19)
// Nilai wakil satu label kelas pada kriteria hidup: batas bawah kelas (atau batas atas untuk kelas terendah).
const wakilLabel = (idKriteria, label) => {
  const k = cariKriteria(KRITERIA_HIDUP, idKriteria).kelas.find((x) => x.label === label);
  assert.ok(k, `label "${label}" tidak ada pada ${idKriteria}`);
  return k.min ?? k.max ?? 0;
};
const LABEL_KODE = { SR: 'Sangat rendah', R: 'Rendah', S: 'Sedang', T: 'Tinggi', ST: 'Sangat tinggi' };
/** Lima label kelas (urutan KTK, KB, P₂O₅, K₂O, C-organik; singkatan SR/R/S/T/ST) → nilai uji tanah wakil. */
const dariLabel = (ktk, kb, p, k, c) => ({
  ktk: wakilLabel('ktk', LABEL_KODE[ktk]), kb: wakilLabel('kb', LABEL_KODE[kb]), p2o5_hcl: wakilLabel('p2o5_hcl', LABEL_KODE[p]),
  k2o_hcl: wakilLabel('k2o_hcl', LABEL_KODE[k]), c_organik: wakilLabel('c_organik', LABEL_KODE[c])
});

test('kelasParameter: hanya number atau teks angka desimal (larik, objek, tanggal, heksadesimal ditolak)', () => {
  // Number([]) = 0 dan Number([5]) = 5 — dulu larik kosong terbaca KTK 0 ("Sangat rendah").
  for (const v of [[], [5], ['12'], new Date(0), '0x10', '0b101', 'Infinity', '1,5e2', '--3', '5 cmol']) {
    assert.equal(kelasParameter(KR, 'ktk', v), null, JSON.stringify(v));
  }
  assert.equal(kelasParameter(KR, 'ktk', '1e2'), 'Sangat tinggi');
  assert.equal(kelasParameter(KR, 'ktk', '+30'), 'Tinggi');
  assert.equal(kelasParameter(KR, 'ktk', '.5e1'), 'Rendah');
  const r = statusKesuburan({ ktk: [], kb: 70, p2o5_hcl: 45, k2o_hcl: 45, c_organik: 2.5 }, KR, ATURAN);
  assert.equal(r.status, null);
  assert.equal(r.alasan, 'kurang');
  assert.deepEqual(r.kurang, ['ktk']);
  assert.equal(r.rincian[0].nilai, null);
});

test('aturan cacat: ktk/kb tidak ditulis tidak cocok dengan apa pun; syarat bukan bilangan bulat; nomor ganda', () => {
  // Dulu baris tanpa ktk diam-diam berlaku untuk semua KTK: KTK S, KB T, 3 T jadi "tinggi" lewat baris 1 (KTK T).
  const tanpaKtk = salin(ATURAN);
  delete tanpaKtk.aturan[0].ktk;
  const r = statusKesuburan(nilai(20, 70, 70, 70, 4), KR, tanpaKtk);
  assert.equal(r.status, 'sedang');
  assert.equal(r.aturan.no, 15);
  assert.ok(periksaAturan(tanpaKtk).galat.some((g) => g.includes('(no 1): ktk wajib diisi')));
  const kbKosong = salin(ATURAN);
  kbKosong.aturan[1].kb = [];
  assert.ok(periksaAturan(kbKosong).galat.some((g) => g.includes('(no 2): kb wajib diisi')));
  const teks = salin(ATURAN);
  teks.aturan[0].syarat.min_T = '2';
  assert.ok(periksaAturan(teks).galat.some((g) => g.includes('syarat.min_T harus bilangan bulat')));
  const tepat = salin(ATURAN);
  tepat.aturan[4].syarat.tepat.S = 1.5;
  assert.ok(periksaAturan(tepat).galat.some((g) => g.includes('syarat.tepat.S harus bilangan bulat')));
  const lain = salin(ATURAN);
  lain.aturan.find((a) => a.no === 11).syarat.lainnya = 'ya';
  assert.ok(periksaAturan(lain).galat.some((g) => g.includes('syarat.lainnya hanya boleh true')));
  const ganda = salin(ATURAN);
  ganda.aturan[1].no = 1;
  const pg = periksaAturan(ganda);
  assert.deepEqual(pg.galat, []);
  assert.ok(pg.peringatan.includes('nomor baris 1 dipakai 2 kali'));
});

// Salinan tabel PPT (1995) yang ditemukan reviu sendiri: Puspita dkk. (2024), Jurnal Agrium 21(4): 293–300, Tabel 3
// (https://ojs.unimal.ac.id/index.php/agrium/article/download/19581/7556). Hanya baris yang sama dengan salinan mayoritas
// yang dipakai: baris 7, 10, 16, 19 salinan itu menyimpang (dicatat di berkas resmi), dan baris "KTK R, KB S, kombinasi
// lain" hilang sehingga nomornya bergeser satu sesudah baris 27 (no 29 salinan = no 30 berkas resmi).
const PPT_SALINAN = [
  { noSalinan: 1, ktk: 'T', kb: 'T', teks: '2T tanpa R', status: 'tinggi', no: 1, contoh: ['T', 'T', 'T', 'ST', 'S'] },
  { noSalinan: 3, ktk: 'T', kb: 'T', teks: '2S tanpa R', status: 'tinggi', no: 3, contoh: ['ST', 'ST', 'S', 'S', 'T'] },
  { noSalinan: 13, ktk: 'T', kb: 'R', teks: '2T dengan R', status: 'rendah', no: 13, contoh: ['T', 'R', 'T', 'T', 'R'] },
  { noSalinan: 21, ktk: 'S', kb: 'R', teks: '3T', status: 'sedang', no: 21, contoh: ['S', 'SR', 'ST', 'T', 'T'] },
  { noSalinan: 26, ktk: 'R', kb: 'T', teks: 'Kombinasi lain', status: 'rendah', no: 26, contoh: ['R', 'T', 'T', 'S', 'R'] },
  // Salinan menulis KB "TSR" (= semua kelas KB); berkas resmi menulis "*".
  { noSalinan: 29, ktk: 'SR', kb: '*', teks: 'Semua kombinasi', status: 'sangat-rendah', no: 30, contoh: ['SR', 'S', 'T', 'T', 'T'] }
];

test('aturan resmi = tabel PPT 1995 pada salinan independen (Puspita dkk. 2024, Tabel 3): 6 baris', { skip: ADA_RESMI ? false : 'src/data/kriteria/status-kesuburan-ppt.json belum ada' }, () => {
  const resmi = bacaJson(BERKAS_RESMI);
  const norm = (s) => String(s).replace(/[≥>\s]/g, '').toLowerCase();
  for (const s of PPT_SALINAN) {
    const nama = `salinan no ${s.noSalinan} ↔ resmi no ${s.no}`;
    const a = resmi.aturan.find((x) => x.no === s.no);
    assert.ok(a, nama);
    assert.equal(a.ktk, s.ktk, `${nama}: KTK`);
    assert.equal(a.kb, s.kb, `${nama}: KB`);
    assert.equal(a.status, s.status, `${nama}: status`);
    assert.ok(norm(a.teks).startsWith(norm(s.teks)), `${nama}: syarat "${a.teks}" ≠ "${s.teks}"`);
    // Ujung ke ujung: kombinasi kelas yang hanya cocok dengan baris itu.
    const r = statusKesuburan(dariLabel(...s.contoh), KRITERIA_HIDUP, resmi);
    assert.equal(r.status, s.status, `${nama}: status kombinasi ${s.contoh.join('/')}`);
    assert.equal(r.aturan.no, s.no, `${nama}: baris yang dipakai`);
  }
});

// Penilaian di pustaka yang TIDAK dipakai sebagai "contoh" berkas resmi. Kelas ditulis seperti di tabel sumber (sumber
// memakai kriteria/ekstrak sedikit berbeda, jadi yang diuji hanya logika kombinasinya):
// - Listianto, Peniwiratri & Ratih (2023), Jurnal Pertanian Agros 25(4): 3423–3430, Tabel 3 (Desa Bigaran, Magelang);
// - Alam dkk. (2026), Agroradix 9(2): 225–240, Tabel 3 (Buton Utara) — baris lain daripada yang ada di berkas resmi.
const PENILAIAN_PUSTAKA = [
  { lokasi: 'Listianto 2023 TS1', kelas: ['S', 'S', 'S', 'S', 'SR'], status: 'rendah', no: 20 },
  { lokasi: 'Listianto 2023 TS2', kelas: ['S', 'T', 'T', 'ST', 'SR'], status: 'rendah', no: 17 },
  { lokasi: 'Listianto 2023 TS4', kelas: ['S', 'R', 'T', 'R', 'SR'], status: 'rendah', no: 22 },
  { lokasi: 'Listianto 2023 TS7', kelas: ['T', 'S', 'S', 'ST', 'R'], status: 'rendah', no: 11 },
  { lokasi: 'Listianto 2023 TS9', kelas: ['R', 'S', 'S', 'T', 'SR'], status: 'rendah', no: 28 },
  { lokasi: 'Listianto 2023 TS10', kelas: ['S', 'S', 'ST', 'R', 'R'], status: 'rendah', no: 20 },
  { lokasi: 'Listianto 2023 TS12', kelas: ['R', 'T', 'ST', 'S', 'SR'], status: 'rendah', no: 26 },
  { lokasi: 'Alam 2026 Ulu Nambo', kelas: ['T', 'T', 'R', 'S', 'S'], status: 'sedang', no: 4 },
  { lokasi: 'Alam 2026 Bonelipu', kelas: ['T', 'T', 'S', 'R', 'S'], status: 'sedang', no: 4 },
  { lokasi: 'Alam 2026 Loji', kelas: ['T', 'T', 'S', 'S', 'S'], status: 'tinggi', no: 3 }
];

test('penilaian pustaka independen (Listianto dkk. 2023; Alam dkk. 2026) cocok dengan aturan resmi', { skip: ADA_RESMI ? false : 'src/data/kriteria/status-kesuburan-ppt.json belum ada' }, () => {
  const resmi = bacaJson(BERKAS_RESMI);
  for (const c of PENILAIAN_PUSTAKA) {
    const r = statusKesuburan(dariLabel(...c.kelas), KRITERIA_HIDUP, resmi);
    assert.equal(r.status, c.status, c.lokasi);
    assert.equal(r.aturan.no, c.no, `${c.lokasi}: nomor aturan`);
  }
});

test('contoh halaman status-kesuburan-tanah cocok dengan kalkulator', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src', 'content', 'kalkulator', 'status-kesuburan-tanah.html'), 'utf8');
  const aturan = ADA_RESMI ? bacaJson(BERKAS_RESMI) : ATURAN;
  const B = BAWAAN['status-kesuburan'];
  const contoh = [B, B.contohRendah];
  const hasil = contoh.map((x) => statusKesuburan({ ktk: x.ktk, kb: x.kb, p2o5_hcl: x.p2o5, k2o_hcl: x.k2o, c_organik: x.c }, KRITERIA_HIDUP, aturan));
  for (const id of ['ktk', 'kb', 'p2o5', 'k2o', 'c_organik']) {
    const sel = hasil.map((r) => { const x = r.rincian.find((y) => y.id === id); return `<td class="num">${fmt(x.nilai, 2)}</td><td>${x.kelasLabel} → ${x.kelas}</td>`; }).join('');
    assert.ok(html.includes(sel), `tabel contoh tidak memuat ${sel} — perbarui src/content/kalkulator/status-kesuburan-tanah.html`);
  }
  for (const r of hasil) {
    assert.ok(r.status, `contoh tanpa status (${r.alasan})`);
    for (const t of [`${r.jumlah.T} T, ${r.jumlah.S} S, ${r.jumlah.R} R`, `status ${LABEL_STATUS[r.status]} → Klaster ${klasterDariStatus(r.status)}`]) {
      assert.ok(html.includes(t), `contoh tidak memuat "${t}" — perbarui halaman (aturan ${ADA_RESMI ? 'resmi' : 'fixture'})`);
    }
  }
  assert.equal(hasil[0].status, 'tinggi');
  assert.equal(hasil[1].status, 'rendah');
  for (const t of [`KTK ${fmt(B.ktk)} cmol(+)/kg`, `KB ${fmt(B.kb)}%`, `C-organik ${fmt(B.c)}%`, `pH ${fmt(B.ph, 1, 1)}`, `pH ${fmt(B.contohRendah.ph, 1, 1)} tergolong ${kelasParameter(KRITERIA_HIDUP, 'ph_h2o', B.contohRendah.ph).toLowerCase()}`]) {
    assert.ok(html.includes(t), `halaman tidak memuat "${t}"`);
  }
});
