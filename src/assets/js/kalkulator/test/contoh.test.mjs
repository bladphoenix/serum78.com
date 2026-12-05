// Uji "contoh perhitungan" di halaman kalkulator cocok dengan hasil kalkulator pada nilai bawaan.
// Kebutuhan tanam, jadwal tanam, dosis pupuk, dan konversi luas memakai data hidup di src/data (hanya dibaca):
// bila agen data mengubah anjuran, uji ini gagal sebagai tanda halaman perlu diperbarui.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as R from '../rumus.js';
import * as PR from '../preset.js';
import { fmt, fmtRentang, fmtRentangJumlah, fmtJumlah, fmtRupiah, rentang } from '../../agro.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');
const B = PR.BAWAAN;
// Slug halaman bisa berbeda dengan id modul (PR.HALAMAN_KALKULATOR, mis. status-kesuburan → status-kesuburan-tanah).
const halaman = (id) => fs.readFileSync(path.join(ROOT, 'src', 'content', 'kalkulator', `${PR.HALAMAN_KALKULATOR[id] || id}.html`), 'utf8');
const json = (...p) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', ...p), 'utf8').replace(/^﻿/, ''));
const pupukHidup = () => Object.fromEntries(fs.readdirSync(path.join(ROOT, 'src', 'data', 'pupuk')).filter((f) => f.endsWith('.json')).map((f) => [f.slice(0, -5), json('pupuk', f)]));
function memuat(id, ...teks) {
  const h = halaman(id);
  for (const t of teks) assert.ok(h.includes(t), `Halaman ${id}: contoh tidak memuat "${t}" — perbarui src/content/kalkulator/${id}.html`);
}

test('semua halaman kalkulator ada, memuat widget yang benar, dan modulnya terdaftar di index.js', () => {
  const indeks = fs.readFileSync(path.join(ROOT, 'src', 'assets', 'js', 'kalkulator', 'index.js'), 'utf8');
  for (const id of Object.keys(B)) {
    assert.ok(indeks.includes(`'${id}': () => import('./${id}.js')`), `${id}: belum terdaftar di index.js`);
    assert.ok(fs.existsSync(path.join(ROOT, 'src', 'assets', 'js', 'kalkulator', `${id}.js`)), `${id}: modul ${id}.js tidak ada`);
    const h = halaman(id);
    assert.ok(h.includes(`data-widget="kalkulator" data-kalkulator="${id}"`), id);
    assert.equal((h.match(/data-widget="kalkulator"/g) || []).length, 1, `${id}: tepat satu widget`);
    for (const bagian of ['Cara memakai', 'Rumus', 'Contoh perhitungan', 'Catatan']) assert.ok(h.includes(bagian), `${id}: bagian ${bagian}`);
    assert.ok(h.includes('class="formula"'), `${id}: div.formula`);
  }
});

test('contoh kadar-air', () => {
  const r = R.keringkan({ bobot: B['kadar-air'].bobot, kaAwal: B['kadar-air'].kaAwal, kaAkhir: B['kadar-air'].kaAkhir });
  memuat('kadar-air', `= ${fmt(r.akhir, 2)} kg`, `${fmt(r.susut, 2)} kg (${fmt(r.susutPersen, 2)}%`, `= ${fmt(r.bahanKering, 2)} kg`);
  for (const ka of [20, 18, 16, 12]) { const w = r.bahanKering * 100 / (100 - ka); memuat('kadar-air', `<td class="num">${fmt(w, 2)}</td><td class="num">${fmt(1000 - w, 2)}</td>`); }
  const k = R.kadarAirDariBobot({ basah: B['kadar-air'].basah, kering: B['kadar-air'].kering });
  memuat('kadar-air', `= ${fmt(k.kaBasah, 2)}%`, `= ${fmt(k.kaKering, 2)}%`);
});

test('contoh populasi-tanaman', () => {
  const b = B['populasi-tanaman'];
  const r = R.hitungPopulasi({ pola: R.polaDariIsian({ tipe: b.tipe, a: b.a, b: b.b }), luasM2: b.luas });
  memuat('populasi-tanaman', `= ${fmt(r.perM2, 2)}\n`, `= ${fmt(r.perHa, 0)} titik`, `= ${fmtJumlah(r.perLuas)} titik`, `${fmt(r.luasPerTitikM2 * 10000, 0)} cm² (${fmt(r.luasPerTitikM2, 4)} m²)`);
  const baris = [
    [{ tipe: 'persegi', a: 20, b: 20 }, 2], [{ tipe: 'legowo', a: 25, b: 12.5, lorong: 50, k: 2 }, 2], [{ tipe: 'persegi', a: 75, b: 20 }, 2], [{ tipe: 'segitiga', satuan: 'm', a: 9 }, 4]
  ];
  for (const [p, d] of baris) {
    const x = R.hitungPopulasi({ pola: R.polaDariIsian(p), luasM2: 1 });
    memuat('populasi-tanaman', `<td class="num">${fmt(x.perM2, d)}</td><td class="num">${fmt(x.perHa, 0)}</td>`);
  }
});

test('contoh kebutuhan-tanam sesuai data hidup padi-sawah dan pupuk', () => {
  const k = json('komoditas', 'padi-sawah.json');
  const pupuk = pupukHidup();
  const pola = R.polaDefault(k);
  const r = R.kebutuhanTanam({ komoditas: k, pola, luasM2: B['kebutuhan-tanam'].luas, pupukMap: pupuk });
  const id = 'kebutuhan-tanam';
  memuat(id, fmt(r.perHa, 0), `<td class="num">${fmt(r.perM2)}</td><td class="num">${fmtJumlah(r.titik)}</td>`);
  memuat(id, `<td class="num">${fmtRentangJumlah(R.kaliR(r.isi, r.perM2))}</td><td class="num">${fmtRentangJumlah(r.bibit)}</td><td class="num">${fmtRentangJumlah(R.kaliR(r.isi, r.perHa))}</td>`);
  memuat(id, `<td class="num">${fmtRentang(r.benih.gM2)} g</td><td class="num">${R.fmtMassaKg(r.benih.kg)}</td><td class="num">${fmtRentang(r.benih.kgHa)} kg</td>`);
  for (const x of r.pupuk) {
    memuat(id, `<td class="num">${fmtRentang(x.gM2)} g</td><td class="num">${R.fmtMassaKg(x.total)}</td><td class="num">${fmtRentang(x.kgHa)} kg</td>`, `${fmtRentang(x.e.dosis)} ${x.e.satuan}`);
  }
  for (const x of r.organik) memuat(id, `${R.fmtMassaKg(R.kaliR(x.gM2, 0.001))}</td><td class="num">${R.fmtMassaKg(x.total)}</td><td class="num">${fmtRentang(x.e.dosis)} t</td>`);
  for (const kode of ['N', 'P2O5', 'K2O']) {
    const x = r.hara.find((y) => y.kode === kode);
    memuat(id, `<td class="num">${fmtRentang(x.gM2)} g</td><td class="num">${R.fmtMassaKg(x.total)}</td><td class="num">${fmtRentang(x.kgHa)} kg</td>`);
  }
  memuat(id, `<td class="num">${fmtRentang(r.hasil.perM2Kg)} kg</td><td class="num">${R.fmtMassaKg(r.hasil.totalKg)}</td><td class="num">${fmtRentang(r.hasil.potensi)} t</td>`);
  const urea = r.pupuk.find((x) => x.slug === 'urea');
  memuat(id, `${fmtRentang(urea.gPerTitik)} g`, `${fmtRentang(urea.karung, 2)} karung`, `${fmtRentangJumlah(r.benih.butir)} butir`);
});

test('contoh jadwal-tanam sesuai data hidup padi-sawah', () => {
  const k = json('komoditas', 'padi-sawah.json');
  const r = R.jadwalTanam({ komoditas: k, tanam: B['jadwal-tanam'].contohTanam, semai: B['jadwal-tanam'].contohSemai });
  for (const e of r.kegiatan.filter((x) => x.dari)) memuat('jadwal-tanam', `<th scope="row">${R.fmtRentangTanggal(e.dari, e.sampai)}</th>`);
  const panen = r.kegiatan.find((e) => e.jenis === 'panen');
  memuat('jadwal-tanam', `${R.selisihHari(B['jadwal-tanam'].contohTanam, panen.dari)}–${R.selisihHari(B['jadwal-tanam'].contohTanam, panen.sampai)} hari`);
});

test('contoh kebutuhan-air', () => {
  const b = B['kebutuhan-air'];
  const r = R.kebutuhanAir({ eto: b.eto, kc: b.kc, luasM2: b.luas, efisiensiPersen: b.efisiensi, luasPerTanamanM2: b.jarakA * b.jarakB / 10000 });
  memuat('kebutuhan-air', `= ${fmt(r.etc, 2)} mm/hari`, `= ${fmt(r.netHarianL, 0)} liter/hari`, `= ${fmt(r.brutoHarianL, 0)} liter/hari`, `= ${fmt(r.brutoMingguanL, 0)} liter`, `${fmt(r.perTanaman.netL, 2)} liter neto`, `= ${fmt(r.perTanaman.brutoL, 2)} liter/hari`);
  const teks = (v) => (Array.isArray(v) ? fmtRentang(v, 2, 2) : fmt(v, 2, 2));
  for (const id of ['padi', 'jagung', 'kedelai', 'tomat', 'tebu', 'kakao', 'karet']) {
    const p = PR.KC_FAO56.find((x) => x.id === id);
    memuat('kebutuhan-air', `<td class="num">${teks(p.tengah)}</td><td class="num">${teks(p.akhir)}</td>`);
  }
});

test('contoh dosis-pupuk sesuai kadar hara data hidup', () => {
  const p = pupukHidup();
  const b = B['dosis-pupuk'];
  const target = { N: b.N, P2O5: b.P2O5, K2O: b.K2O };
  const sumber = { N: p[b.sumberN], P2O5: p[b.sumberP], K2O: p[b.sumberK] };
  const r = R.dosisDariHara({ target, sumber });
  const kg = Object.fromEntries(r.baris.map((x) => [x.pupuk.slug, x.kgHa]));
  memuat('dosis-pupuk', `= ${fmt(kg['sp-36'])} kg/ha`, `= ${fmt(kg.kcl)} kg/ha`, `= ${fmt(kg.urea)} kg/ha → ${fmt(kg.urea / 50, 2)} karung, ${fmt(kg.urea / 10)} g/m²`);
  memuat('dosis-pupuk', `belerang ${fmt(r.hara.find((x) => x.kode === 'S').kgHa)} kg/ha`);
  const n = R.dosisDariHara({ target, strategi: 'npk', npk: p[b.npk], sumber });
  const kn = Object.fromEntries(n.baris.map((x) => [x.pupuk.slug, x.kgHa]));
  memuat('dosis-pupuk', `= ${fmt(kn[b.npk])} kg/ha`, `urea ${fmt(64)} ÷ 46% = ${fmt(kn.urea)} kg/ha`, `KCl 24 ÷ 60% = ${fmt(kn.kcl)} kg/ha`);
  memuat('dosis-pupuk', `<td class="num">${fmt(kg.urea + kg['sp-36'] + kg.kcl)} kg</td>`, `<td class="num">${fmt(kn[b.npk] + kn.urea + kn.kcl)} kg</td>`);
});

test('contoh kebutuhan-kapur', () => {
  const b = B['kebutuhan-kapur'];
  const r = R.kebutuhanKapur({ alDd: b.alDd, faktor: b.faktor, kedalamanCm: b.kedalaman, bd: b.bd, cce: 100, luasM2: 10000 });
  memuat('kebutuhan-kapur', `= ${fmt(r.caco3THa, 2)} t/ha`, `${fmt(r.kgLuas, 0)} kg untuk 1 ha = ${fmt(r.kgLuas / 50, 0)} karung 50 kg = ${fmt(r.gM2, 0)} g/m²`);
  for (const k of PR.KAPUR) {
    const t = r.caco3THa * 100 / k.cce;
    memuat('kebutuhan-kapur', `<td class="num">${fmt(k.cce)}%</td><td class="num">${fmt(t, 2)}</td><td class="num">${fmt(t * 100, 0)}</td>`);
  }
});

test('contoh kompos-cn dan tabel preset', () => {
  const bahan = B['kompos-cn'].bahan.map((x) => ({ ...PR.BAHAN_KOMPOS.find((y) => y.id === x.id), berat: x.berat }));
  const c = R.komposCN(bahan);
  const s = R.saranKompos(c);
  memuat('kompos-cn', `= ${fmt(c.cn, 1)}`, `= ${fmt(c.ka, 1)}%`, `<td class="num">${fmt(c.kering, 2)} kg</td><td class="num">${fmt(c.C, 2)} kg</td><td class="num">${fmt(c.N, 3)} kg</td>`);
  for (const x of s.cn) memuat('kompos-cn', `±${fmt(x.kg[0], 0)}–${fmt(x.kg[1], 0)} kg ${x.nama.toLowerCase()}`);
  const isian = (v) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 6 }).format(v);
  for (const p of PR.BAHAN_KOMPOS) memuat('kompos-cn', `<td class="num">${isian(p.ka)}</td><td class="num">${isian(p.c)}</td><td class="num">${isian(p.n)}</td><td class="num">${fmt(p.c / p.n, 1)}</td>`);
});

test('contoh larutan-semprot', () => {
  const b = B['larutan-semprot'];
  const r = R.larutanSemprot({ konsentrasi: b.konsentrasi, tangkiL: b.tangki, volumeHa: b.volume, luasM2: b.luas });
  memuat('larutan-semprot', `= ${fmt(r.perTangki)} ml`, `= ${fmt(r.volumeTotal)} liter`, `= ${fmt(r.jumlahTangki, 2)} tangki (${r.tangkiPenuh} tangki penuh + ${fmt(r.sisaL)} liter)`, `= ${fmt(r.totalBahan)} ml`, `setara ${fmt(r.dosisHa)} ml per hektare`);
  const d = R.larutanSemprot({ mode: 'dosis', dosisHa: b.dosis * 1000, tangkiL: b.tangki, volumeHa: b.volume, luasM2: b.luas });
  memuat('larutan-semprot', `= ${fmt(d.konsentrasi, 2)} ml per liter air, atau ${fmt(d.perTangki)} ml per tangki`);
});

test('contoh ubinan', () => {
  const b = B.ubinan;
  const r = R.ubinan({ luasUbinanM2: b.panjang * b.lebar, bobotKg: b.bobot, kaPanen: b.ka, kaAcuan: b.kaAcuan, rendemenPersen: b.rendemen, luasM2: b.luas });
  memuat('ubinan', `= ${fmt(r.gkp, 2)} t/ha`, `= ${fmt(r.gkg, 2)} t/ha`, `= ${fmt(r.beras, 2)} t/ha`, `${R.fmtMassaKg(r.produksi.gkp)} GKP = ${R.fmtMassaKg(r.produksi.gkg)} GKG = ${R.fmtMassaKg(r.produksi.beras)} beras`);
  memuat('ubinan', `${fmt(100 * 0.046875, 2)} m²`, fmt(PR.KONVERSI_GKP_GKG_BPS, 2), fmt(PR.RENDEMEN_BERAS, 2));
});

test('contoh usaha-tani', () => {
  const b = B['usaha-tani'];
  const u = R.usahaTani({ biaya: b.biaya, produksi: b.produksi, harga: b.harga, luasM2: 10000 });
  for (const x of u.rows) memuat('usaha-tani', `<td class="num">${fmtRupiah(x.harga)}</td><td class="num">${fmtRupiah(x.nilai)}</td>`);
  memuat('usaha-tani', fmtRupiah(u.total), `= ${fmtRupiah(u.penerimaan)}`, `= ${fmtRupiah(u.pendapatan)}`, `= ${fmt(u.rc, 2)}`, `= ${fmt(u.bc, 2)}`, `= ${fmtRupiah(u.bepHarga)} per kg`, `= ${fmt(u.bepProduksi, 0)} kg`);
});

test('contoh bibit-pohon', () => {
  const b = B['bibit-pohon'];
  const pola = R.polaDariIsian({ tipe: b.tipe, satuan: 'm', a: b.a, b: b.b });
  const r = R.bibitPohon({ pola, luasM2: 10000, sulamPersen: b.sulam, cadanganPersen: b.cadangan, lubangCm: { p: 30, l: 30, d: 30 } });
  memuat('bibit-pohon', `= ${fmtJumlah(r.lubang)} pohon`, `→ ${fmtJumlah(r.sulaman)} bibit`, `= ${fmtJumlah(r.total)} bibit`, `${fmt(r.galian.perLubangM3, 3)} m³`, `= ${fmt(r.galian.totalM3, 1)} m³`);
  const jarak = [[2, 2], [3, 2], [3, 3], [4, 4], [5, 5]];
  for (const [a, bb] of jarak) {
    const x = R.bibitPohon({ pola: R.polaDariIsian({ tipe: 'persegi', satuan: 'm', a, b: bb }), luasM2: 10000, sulamPersen: 10 });
    memuat('bibit-pohon', `<td class="num">${fmtJumlah(x.lubang)}</td><td class="num">${fmtJumlah(x.total)}</td>`);
  }
  const s = R.bibitPohon({ pola: R.polaDariIsian({ tipe: 'segitiga', satuan: 'm', a: 9 }), luasM2: 10000, sulamPersen: 10 });
  memuat('bibit-pohon', `<td class="num">${fmtJumlah(s.lubang)}</td><td class="num">${fmtJumlah(s.total)}</td>`);
});

test('contoh volume-kayu', () => {
  const b = B['volume-kayu'];
  const v3 = (x) => fmt(x, 3, 3);
  memuat('volume-kayu', `= ${v3(0.25 * Math.PI * (b.d / 100) ** 2 * b.t * b.f)} m³`, `= ${v3(R.volumeBrereton(b.dp, b.du, b.L).volume)} m³`, `= ${v3(R.volumeSmalian(b.dp, b.du, b.L))} m³`);
  const p14 = R.volumeBrereton(73.5, 70.5, 10.56, true);
  memuat('volume-kayu', `= ${v3(p14.volume)} m³`, `d = 71,5 → ${p14.d} cm`, `10,56 m → ${fmt(p14.p, 2, 2)} m`);
});

test('contoh konversi-luas sesuai satuan hidup', () => {
  const s = json('satuan.json').luas;
  const rows = Object.fromEntries(R.konversiLuasSemua(1, 'ha', s).map((x) => [x.kode, x.nilai]));
  memuat('konversi-luas', `<td class="num">${fmt(rows.m2)}</td>`, `<td class="num">${fmt(rows.are)}</td>`, `<td class="num">${fmt(rows.km2, 2)}</td>`);
  const h = Object.fromEntries(R.konversiHasil(B['konversi-luas'].hasil, 't/ha', R.daftarSatuanHasil(s)).map((x) => [x.kode, x.nilai]));
  for (const kode of ['kw/ha', 'kg/ha', 'kg/are', 'kg/m2', 'g/m2']) memuat('konversi-luas', `<td class="num">${fmt(h[kode])}</td>`);
  const bata = s.find((x) => x.kode === 'bata');
  if (bata) memuat('konversi-luas', `1 bata = ${fmt(bata.m2)} m²`, `= ${fmt(10000 / bata.m2, 1)} bata`, `= ${fmt(h['kg/bata'], 1)} kg per bata`);
});

test('nilai bawaan widget sama dengan preset yang diuji', () => {
  assert.equal(rentang(PR.KC_FAO56.find((x) => x.id === B['kebutuhan-air'].tanaman).tengah)[0], B['kebutuhan-air'].kc);
});
