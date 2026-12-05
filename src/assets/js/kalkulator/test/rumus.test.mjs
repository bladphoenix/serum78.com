// Uji fungsi murni kalkulator: node --test src/assets/js/kalkulator/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as R from '../rumus.js';
import * as PR from '../preset.js';
import { fmt, fmtRentang } from '../../agro.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const fixture = (n) => JSON.parse(fs.readFileSync(path.join(DIR, 'fixtures', n), 'utf8'));
const KOM = Object.fromEntries(fixture('komoditas-uji.json').map((k) => [k.slug, k]));
const PUPUK = Object.fromEntries(fixture('pupuk-uji.json').map((p) => [p.slug, p]));
const SATUAN = fixture('satuan-uji.json').luas;
const dekat = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);
const dekatR = (a, b, eps = 1e-6) => { assert.ok(a, 'rentang kosong'); dekat(a[0], b[0], eps); dekat(a[1], b[1], eps); };

test('parseRentang menerima angka, rentang, dan format Indonesia', () => {
  assert.deepEqual(R.parseRentang('2'), [2, 2]);
  assert.deepEqual(R.parseRentang('2–3'), [2, 3]);
  assert.deepEqual(R.parseRentang('2-3'), [2, 3]);
  assert.deepEqual(R.parseRentang('3 – 2'), [2, 3]);
  assert.deepEqual(R.parseRentang('2 sampai 3'), [2, 3]);
  assert.deepEqual(R.parseRentang('12,5'), [12.5, 12.5]);
  assert.deepEqual(R.parseRentang('1.250–1.500'), [1250, 1500]);
  assert.deepEqual(R.parseRentang([4, 6]), [4, 6]);
  assert.equal(R.parseRentang(''), null);
  assert.equal(R.parseRentang('abc'), null);
  assert.equal(R.parseRentang('1–2–3'), null);
});

test('parseDaftarAngka untuk jarak dalam baris', () => {
  assert.deepEqual(R.parseDaftarAngka('12,5; 25; 25; 12,5'), [12.5, 25, 25, 12.5]);
  assert.equal(R.parseDaftarAngka(''), null);
  assert.ok(Number.isNaN(R.parseDaftarAngka('12,5; x')));
});

test('populasi pola persegi, segitiga, legowo, baris ganda', () => {
  const p1 = R.hitungPopulasi({ pola: R.polaDariIsian({ tipe: 'persegi', a: 25, b: 25 }), luasM2: 1000 });
  dekat(p1.perM2, 16); dekat(p1.perHa, 160000); dekat(p1.perLuas, 16000); dekat(p1.luasPerTitikM2, 0.0625);
  const p2 = R.hitungPopulasi({ pola: R.polaDariIsian({ tipe: 'legowo', a: 25, b: 12.5, lorong: 50, k: 2 }), luasM2: 10000 });
  dekat(p2.perM2, 21.333333333);
  const p3 = R.hitungPopulasi({ pola: R.polaDariIsian({ tipe: 'segitiga', satuan: 'm', a: 9 }), luasM2: 10000 });
  assert.equal(fmt(p3.perHa, 0), '143');
  // legowo 4:1 dengan jarak berbeda per baris: (8 + 4 + 4 + 8) × 100 ÷ (3 × 25 + 50)
  const p4 = R.hitungPopulasi({ pola: R.polaDariIsian({ tipe: 'legowo', a: 25, b: 25, lorong: 50, k: 4, dalamBaris: [12.5, 25, 25, 12.5] }), luasM2: 1 });
  dekat(p4.perM2, 24 * 100 / 125);
  // satuan meter = satuan cm × 100
  dekat(R.hitungPopulasi({ pola: R.polaDariIsian({ tipe: 'persegi', satuan: 'm', a: 3, b: 3 }), luasM2: 10000 }).perHa, 10000 / 9);
});

test('kebutuhanTanam padi (fixture): titik, bibit, benih, pupuk, hara, hasil', () => {
  const k = KOM['padi-sawah'];
  const pola = R.polaDefault(k);
  const r = R.kebutuhanTanam({ komoditas: k, pola, luasM2: 1000, pupukMap: PUPUK });
  dekat(r.perHa, 213333);
  dekat(r.titik, 21333.3);
  dekatR(r.bibit, [42666.6, 63999.9]);
  dekatR(r.benih.kg, [2, 2.5]);
  dekatR(r.benih.butir, [2000 * 1000 / 30, 2500 * 1000 / 25]);
  const urea = r.pupuk.find((x) => x.slug === 'urea');
  dekatR(urea.total, [20, 30]);
  dekatR(urea.karung, [0.4, 0.6]);
  dekatR(urea.gM2, [20, 30]);
  dekatR(urea.gPerTitik, [200000 / 213333, 300000 / 213333]);
  const N = r.hara.find((x) => x.kode === 'N');
  dekatR(N.kgHa, [92, 138]);
  const S = r.hara.find((x) => x.kode === 'S');
  dekatR(S.kgHa, [2.5, 5]);
  const Cl = r.hara.find((x) => x.kode === 'Cl');
  dekatR(Cl.kgHa, [23, 46]);
  dekatR(r.hasil.totalKg, [600, 900]);
  dekatR(r.hasil.perM2Kg, [0.6, 0.9]);
  assert.equal(r.alternatif.length, 1);
  dekatR(r.organik[0].total, [200, 500]);
  assert.equal(r.tahunan, false);
});

test('kebutuhanTanam: sulaman dan koreksi daya tumbuh', () => {
  const k = KOM['uji-jagung'];
  const r = R.kebutuhanTanam({ komoditas: k, pola: R.polaDefault(k), luasM2: 10000, sulamPersen: 10, dayaTumbuh: 75, pupukMap: PUPUK });
  dekat(r.titik, 66666.6667);
  dekatR(r.bibitTotal, [73333.3333, 73333.3333]);
  dekat(r.benih.faktor, 90 / 75);
  dekatR(r.benih.kg, [18, 24]);
  assert.ok(r.benih.koreksi);
});

test('kebutuhanTanam: anjuran benih mengikuti jumlah bibit pola/isi yang dipilih', () => {
  const k = KOM['padi-sawah'];
  const acuan = R.kebutuhanTanam({ komoditas: k, pola: R.polaDefault(k), luasM2: 1000, pupukMap: PUPUK });
  assert.equal(acuan.benih.faktorPola, 1);
  const tegel = R.kebutuhanTanam({ komoditas: k, pola: k.pola_tanam.find((p) => p.id === 'tegel-25x25'), luasM2: 1000, pupukMap: PUPUK });
  dekat(tegel.benih.faktorPola, 16 / 21.3333);
  dekatR(tegel.benih.kg, [2 * 16 / 21.3333, 2.5 * 16 / 21.3333]);
  assert.ok(tegel.catatan.some((c) => c.includes('pola acuan')));
  const satuBibit = R.kebutuhanTanam({ komoditas: k, pola: R.polaDefault(k), luasM2: 1000, isi: [1, 1], pupukMap: PUPUK });
  dekatR(satuBibit.benih.kg, [0.8, 1]);
});

test('kebutuhanTanam: komoditas kustom memakai bobot 1.000 butir', () => {
  const pola = R.polaDariIsian({ tipe: 'persegi', a: 50, b: 50 });
  const r = R.kebutuhanTanam({ komoditas: null, pola, luasM2: 100, isi: [2, 2], dayaTumbuh: 80, bobot1000: [100, 100] });
  dekat(r.titik, 400);
  dekatR(r.benih.butir, [1000, 1000]);
  dekatR(r.benih.kg, [0.1, 0.1]);
  assert.equal(r.pupuk.length, 0);
});

test('kebutuhanTanam: tanaman tahunan dengan dosis per pohon dan hasil t/ha/tahun', () => {
  const k = KOM['uji-tahunan'];
  const r = R.kebutuhanTanam({ komoditas: k, pola: R.polaDefault(k), luasM2: 10000, sulamPersen: 10, pupukMap: PUPUK });
  assert.equal(r.tahunan, true);
  dekat(r.titik, 143);
  dekatR(r.bibitTotal, [157.3, 157.3]);
  const u = r.pupuk[0];
  dekatR(u.gPerTitik, [1000, 2000]);
  dekatR(u.total, [143, 286]);
  dekatR(r.hasil.totalKg, [20000, 30000]);
  assert.equal(r.hasil.periode, 'tahun');
});

test('uraiSatuanHasil', () => {
  assert.deepEqual(R.uraiSatuanHasil('t/ha'), { kg: 1000, desk: '', per: 'ha', periode: null });
  assert.deepEqual(R.uraiSatuanHasil('t TBS/ha/tahun'), { kg: 1000, desk: 'TBS', per: 'ha', periode: 'tahun' });
  assert.deepEqual(R.uraiSatuanHasil('kg/pohon/tahun'), { kg: 1, desk: '', per: 'pohon', periode: 'tahun' });
  assert.equal(R.uraiSatuanHasil('ikat'), null);
});

test('uraiWaktu: HST, rentang ganda, MST, saat tanam, teks', () => {
  assert.deepEqual(R.uraiWaktu('7–10 HST').selang.map((x) => [x.dari, x.sampai, x.basis]), [[7, 10, 'tanam']]);
  assert.deepEqual(R.uraiWaktu('3 kali: 7–10, 21–28, 35–42 HST').selang.map((x) => [x.dari, x.sampai]), [[7, 10], [21, 28], [35, 42]]);
  assert.deepEqual(R.uraiWaktu('2 MST').selang.map((x) => [x.dari, x.sampai]), [[14, 14]]);
  assert.deepEqual(R.uraiWaktu('Seluruhnya saat tanam s.d. 10 HST').selang.map((x) => [x.dari, x.sampai]), [[0, 10]]);
  assert.deepEqual(R.uraiWaktu('Saat tanam').selang.map((x) => [x.dari, x.sampai]), [[0, 0]]);
  assert.equal(R.uraiWaktu('21 HSS').selang[0].basis, 'semai');
  assert.equal(R.uraiWaktu('1–2 BST').selang[0].unit, 'bulan');
  const t = R.uraiWaktu('Pengolahan tanah terakhir');
  assert.equal(t.selang.length, 0);
  assert.equal(t.sebelum, true);
  assert.equal(R.uraiWaktu('Awal musim hujan').selang.length, 0);
  assert.deepEqual(R.uraiWaktu('7 hari sebelum tanam').selang.map((x) => [x.dari, x.sampai]), [[-7, -7]]);
});

test('tanggal: tambah hari/bulan, validasi, format', () => {
  assert.equal(R.tambahHari('2026-12-01', 7), '2026-12-08');
  assert.equal(R.tambahHari('2026-11-10', 105), '2027-02-23');
  assert.equal(R.tambahBulan('2026-01-31', 1), '2026-02-28');
  assert.equal(R.isoValid('2026-02-30'), false);
  assert.equal(R.isoValid('2028-02-29'), true);
  assert.equal(R.fmtRentangTanggal('2026-12-08', '2026-12-11'), '8–11 Desember 2026');
  assert.equal(R.fmtRentangTanggal('2027-02-23', '2027-03-15'), '23 Februari – 15 Maret 2027');
  assert.equal(R.fmtRentangTanggal('2026-12-29', '2027-01-05'), '29 Desember 2026 – 5 Januari 2027');
  assert.equal(R.selisihHari('2026-12-01', '2027-02-23'), 84);
});

test('jadwalTanam padi (fixture) dengan semai dan tanam', () => {
  const r = R.jadwalTanam({ komoditas: KOM['padi-sawah'], tanam: '2026-12-01', semai: '2026-11-10' });
  const ke = (j) => r.kegiatan.map((e) => `${e.jenis}|${e.dari || ''}|${e.sampai || ''}`).filter((x) => x.startsWith(j));
  assert.deepEqual(r.kegiatan[0].jenis, 'semai');
  assert.ok(r.kegiatan[1].sebelum && !r.kegiatan[1].dari, 'pengolahan tanah tepat sebelum tanam');
  assert.equal(r.kegiatan[2].jenis, 'tanam');
  assert.deepEqual(ke('pupuk|2'), ['pupuk|2026-12-01|2026-12-11', 'pupuk|2026-12-08|2026-12-11', 'pupuk|2026-12-22|2026-12-29', 'pupuk|2027-01-05|2027-01-12']);
  assert.deepEqual(ke('panen'), ['panen|2027-02-23|2027-03-15']);
  assert.equal(r.catatan.length, 0);
  const tanpaSemai = R.jadwalTanam({ komoditas: KOM['padi-sawah'], tanam: '2026-12-01' });
  assert.equal(tanpaSemai.catatan.length, 1, 'ada peringatan umur HSS');
});

test('jadwalTanam: MST, saat tanam, penyiangan, umur bulan', () => {
  const j = R.jadwalTanam({ komoditas: KOM['uji-jagung'], tanam: '2026-01-01' });
  const pupuk = j.kegiatan.filter((e) => e.jenis === 'pupuk').map((e) => e.dari);
  assert.deepEqual(pupuk, ['2026-01-01', '2026-01-15']);
  const t = R.jadwalTanam({ komoditas: KOM['uji-tahunan'], tanam: '2026-01-31' });
  assert.equal(t.kegiatan.find((e) => e.jenis === 'pemeliharaan').dari, '2026-02-28');
  const p = t.kegiatan.find((e) => e.jenis === 'panen');
  assert.deepEqual([p.dari, p.sampai], ['2028-07-31', '2029-01-31']);
});

test('buatIcs: struktur, CRLF, lipat baris ≤ 75 oktet', () => {
  const r = R.jadwalTanam({ komoditas: KOM['padi-sawah'], tanam: '2026-12-01', semai: '2026-11-10' });
  const ics = R.buatIcs(r.kegiatan, { judul: 'Uji', dibuat: new Date('2026-11-19T00:00:00Z') });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, r.kegiatan.filter((e) => e.dari).length);
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261208\r\nDTEND;VALUE=DATE:20261212'));
  const enc = new TextEncoder();
  for (const line of ics.split('\r\n')) assert.ok(enc.encode(line).length <= 75, `baris terlalu panjang: ${line}`);
  assert.ok(!/[^\r]\n/.test(ics), 'semua baris diakhiri CRLF');
});

test('kebutuhanAir dan nilai Kc', () => {
  const r = R.kebutuhanAir({ eto: 4.5, kc: 1.2, luasM2: 1000, efisiensiPersen: 60, luasPerTanamanM2: 0.15 });
  dekat(r.etc, 5.4); dekat(r.netHarianL, 5400); dekat(r.brutoHarianL, 9000); dekat(r.brutoMingguanL, 63000);
  dekat(r.perTanaman.netL, 0.81); dekat(r.perTanaman.brutoL, 1.35);
  const padi = PR.KC_FAO56.find((x) => x.id === 'padi');
  assert.equal(R.nilaiKc(padi, 'akhir'), 0.75);
  assert.equal(R.nilaiKc(padi, 'tengah'), 1.2);
});

test('dosisDariHara: pupuk tunggal', () => {
  const r = R.dosisDariHara({ target: { N: 100, P2O5: 36, K2O: 60 }, sumber: { N: PUPUK.urea, P2O5: PUPUK['sp-36'], K2O: PUPUK.kcl } });
  const kg = Object.fromEntries(r.baris.map((b) => [b.pupuk.slug, b.kgHa]));
  dekat(kg['sp-36'], 100); dekat(kg.kcl, 100); dekat(kg.urea, 100 / 0.46);
  assert.equal(r.lebih.length, 0); assert.equal(r.kurang.length, 0);
  const S = r.hara.find((x) => x.kode === 'S');
  dekat(S.kgHa, 5);
});

test('dosisDariHara: NPK otomatis lalu ditambal, dan sumber N dari DAP/KNO3', () => {
  const r = R.dosisDariHara({ target: { N: 100, P2O5: 36, K2O: 60 }, strategi: 'npk', npk: PUPUK['npk-phonska'], sumber: { N: PUPUK.urea, P2O5: PUPUK['sp-36'], K2O: PUPUK.kcl } });
  const kg = Object.fromEntries(r.baris.map((b) => [b.pupuk.slug, b.kgHa]));
  dekat(kg['npk-phonska'], 240); dekat(kg.urea, 64 / 0.46); dekat(kg.kcl, 40);
  assert.equal(kg['sp-36'], undefined);
  const r2 = R.dosisDariHara({ target: { N: 50, P2O5: 46, K2O: 46 }, sumber: { N: PUPUK.urea, P2O5: PUPUK.dap, K2O: PUPUK.kno3 } });
  const kg2 = Object.fromEntries(r2.baris.map((b) => [b.pupuk.slug, b.kgHa]));
  dekat(kg2.dap, 100); dekat(kg2.kno3, 100); dekat(kg2.urea, (50 - 18 - 13) / 0.46);
  const r3 = R.dosisDariHara({ target: { N: 10, P2O5: 100, K2O: 0 }, strategi: 'npk', npk: PUPUK['npk-phonska'], npkDosis: 300, sumber: { N: PUPUK.urea, P2O5: PUPUK['sp-36'], K2O: PUPUK.kcl } });
  assert.deepEqual(r3.lebih.map((x) => x.kode).sort(), ['K2O', 'N']);
});

test('haraDariDaftar: pupuk → hara per ha dan per m²', () => {
  const h = R.haraDariDaftar([{ pupuk: PUPUK.urea, kg: 25 }, { pupuk: PUPUK['sp-36'], kg: 10 }, { pupuk: PUPUK.kcl, kg: 10 }], 1000);
  const N = h.find((x) => x.kode === 'N');
  dekat(N.kg, 11.5); dekat(N.kgHa, 115); dekat(N.gM2, 11.5);
  dekat(h.find((x) => x.kode === 'K2O').kgHa, 60);
});

test('kebutuhanKapur: metode Al-dd dan setara aturan praktis faktor × Al-dd t/ha', () => {
  const r = R.kebutuhanKapur({ alDd: 2, faktor: 1.5, kedalamanCm: 20, bd: 1, cce: 100, luasM2: 10000 });
  dekat(r.caco3THa, 3); dekat(r.tHa, 3); dekat(r.kgLuas, 3000); dekat(r.gM2, 300); assert.equal(r.bertahap, false);
  dekat(R.kebutuhanKapur({ alDd: 2, faktor: 1.5, cce: 109 }).tHa, 3 / 1.09);
  assert.equal(R.kebutuhanKapur({ alDd: 4, faktor: 1.5, kedalamanCm: 20, bd: 1.2 }).bertahap, true);
});

test('komposCN dan saran: menambah bahan hasil hitung tepat mencapai target', () => {
  const b = (id, berat) => ({ ...PR.BAHAN_KOMPOS.find((x) => x.id === id), berat });
  const c = R.komposCN([b('jerami-padi', 100), b('kotoran-sapi', 100)]);
  dekat(c.kering, 96.9); dekat(c.C, 38.17894); dekat(c.N, 0.80716); dekat(c.ka, 51.55);
  assert.equal(fmt(c.cn, 1), '47,3');
  const s = R.saranKompos(c);
  assert.equal(s.status, 'tinggi');
  const ayam = s.cn.find((x) => x.id === 'kotoran-ayam');
  const c2 = R.komposCN([b('jerami-padi', 100), b('kotoran-sapi', 100), b('kotoran-ayam', ayam.kg[0])]);
  dekat(c2.cn, 30, 1e-9);
  const c3 = R.komposCN([b('kotoran-ayam', 100)]);
  assert.equal(R.saranKompos(c3).status, 'rendah');
  const kering = R.komposCN([b('serbuk-gergaji', 10), b('kotoran-ayam', 10)]);
  const sk = R.saranKompos(kering);
  assert.equal(sk.air.jenis, 'kering');
  const w = sk.air.liter[0];
  dekat((kering.air + w) / (kering.basah + w) * 100, 50, 1e-9);
});

test('larutanSemprot: mode konsentrasi dan dosis', () => {
  const a = R.larutanSemprot({ konsentrasi: 2, tangkiL: 16, volumeHa: 400, luasM2: 1000 });
  dekat(a.perTangki, 32); dekat(a.volumeTotal, 40); dekat(a.jumlahTangki, 2.5); assert.equal(a.tangkiPenuh, 2); dekat(a.sisaL, 8); dekat(a.totalBahan, 80); dekat(a.dosisHa, 800);
  const b = R.larutanSemprot({ mode: 'dosis', dosisHa: 1000, tangkiL: 16, volumeHa: 400, luasM2: 1000 });
  dekat(b.konsentrasi, 2.5); dekat(b.perTangki, 40); dekat(b.totalBahan, 100);
});

test('ubinan, kadar air', () => {
  const u = R.ubinan({ luasUbinanM2: 6.25, bobotKg: 4, kaPanen: 25, kaAcuan: 14, rendemenPersen: 64.02, luasM2: 1000 });
  dekat(u.gkp, 6.4); dekat(u.gkg, 6.4 * 75 / 86); dekat(u.beras, 6.4 * 75 / 86 * 0.6402); dekat(u.produksi.gkp, 640);
  const k = R.keringkan({ bobot: 1000, kaAwal: 25, kaAkhir: 14 });
  assert.equal(fmt(k.akhir, 2), '872,09'); assert.equal(fmt(k.susut, 2), '127,91'); assert.equal(fmt(k.susutPersen, 2), '12,79'); dekat(k.bahanKering, 750);
  const ka = R.kadarAirDariBobot({ basah: 100, kering: 86 });
  dekat(ka.kaBasah, 14); assert.equal(fmt(ka.kaKering, 2), '16,28');
});

test('usahaTani: biaya, R/C, B/C, BEP, per ha', () => {
  const u = R.usahaTani({ biaya: PR.BAWAAN['usaha-tani'].biaya, produksi: 6000, harga: 6500, luasM2: 10000 });
  assert.equal(u.total, 13407000); assert.equal(u.penerimaan, 39000000); assert.equal(u.pendapatan, 25593000);
  assert.equal(fmt(u.rc, 2), '2,91'); assert.equal(fmt(u.bc, 2), '1,91');
  dekat(u.bepHarga, 13407000 / 6000); dekat(u.bepProduksi, 13407000 / 6500);
  const kecil = R.usahaTani({ biaya: [{ kategori: 'benih', jumlah: 1, harga: 1000 }], produksi: 10, harga: 50, luasM2: 1000 });
  assert.equal(kecil.perHa.biaya, 10000); assert.ok(kecil.rc < 1);
  assert.equal(R.usahaTani({ biaya: [], produksi: 0, harga: 0 }).rc, null);
});

test('bibitPohon: lubang, sulaman, cadangan, galian', () => {
  const r = R.bibitPohon({ pola: R.polaDariIsian({ tipe: 'persegi', satuan: 'm', a: 3, b: 3 }), luasM2: 10000, sulamPersen: 10, cadanganPersen: 0, lubangCm: { p: 30, l: 30, d: 30 } });
  assert.equal(r.lubang, 1111); assert.equal(r.sulaman, 112); assert.equal(r.cadangan, 0); assert.equal(r.total, 1223);
  dekat(r.galian.perLubangM3, 0.027); assert.equal(fmt(r.galian.totalM3, 1), '30');
  const r2 = R.bibitPohon({ pola: R.polaDariIsian({ tipe: 'persegi', satuan: 'm', a: 2, b: 2 }), luasM2: 10000, sulamPersen: 10, cadanganPersen: 10 });
  assert.equal(r2.sulaman, 250, 'pembulatan ke atas tidak menambah 1 pada bilangan bulat'); assert.equal(r2.cadangan, 275); assert.equal(r2.total, 3025);
});

test('volume kayu: pohon berdiri, Brereton (contoh P.14/2009), Smalian, Huber', () => {
  const R0 = R.volumeBrereton(32, 28, 4);
  assert.equal(fmt(R0.volume, 3, 3), '0,283');
  assert.equal(fmt(R.volumeSmalian(32, 28, 4), 3, 3), '0,284');
  assert.equal(fmt(R.volumeHuber(30, 4), 3, 3), '0,283');
  const p14 = R.volumeBrereton(73.5, 70.5, 10.56, true);
  assert.equal(p14.d, 71); assert.equal(p14.p, 10.5); assert.equal(fmt(p14.volume, 3, 3), '4,157');
});

test('konversi luas dan hasil', () => {
  const rows = Object.fromEntries(R.konversiLuasSemua(1, 'ha', SATUAN).map((x) => [x.kode, x.nilai]));
  dekat(rows.m2, 10000); dekat(rows.are, 100); dekat(rows.km2, 0.01); dekat(rows.bata, 10000 / 14);
  const daftar = R.daftarSatuanHasil(SATUAN);
  const h = Object.fromEntries(R.konversiHasil(6, 't/ha', daftar).map((x) => [x.kode, x.nilai]));
  dekat(h['kw/ha'], 60); dekat(h['kg/ha'], 6000); dekat(h['kg/m2'], 0.6); dekat(h['g/m2'], 600); dekat(h['kg/are'], 60); dekat(h['kg/bata'], 8.4);
  dekat(R.luasKeM2(2, 'bau', SATUAN), 14193);
  assert.equal(R.luasKeM2(1, 'tidak-ada', SATUAN), null);
});

test('keCsv: BOM, pemisah, kutip', () => {
  const s = R.keCsv([['a', 'b'], ['x,y', 1.5], ['ki"ri', null]]);
  assert.ok(s.startsWith('﻿a,b\r\n'));
  assert.ok(s.includes('"x,y",1.5'));
  assert.ok(s.includes('"ki""ri",'));
  assert.ok(R.keCsv([['n', 1.5]], ';').includes('n;1,5'));
});

test('kelompokKomoditas dan format massa', () => {
  const g = R.kelompokKomoditas(Object.values(KOM));
  assert.deepEqual(g.map((x) => x.kelompok), ['pangan', 'perkebunan']);
  assert.equal(R.fmtMassaKg([0.25, 0.5]), '250–500 g');
  assert.equal(R.fmtMassaKg([20, 25]), '20–25 kg');
  assert.equal(R.fmtMassaKg(25000), '25 t');
  assert.equal(R.fmtLiter(9000), '9.000 L (9 m³)');
});

test('tambahBulan: pecahan bulan ditambahkan sebagai hari (bukan dibulatkan ke bulan penuh)', () => {
  assert.equal(R.tambahBulan('2026-12-01', 3.5), '2027-03-16');
  assert.equal(R.tambahBulan('2026-12-01', -1.5), '2026-10-17');
  assert.equal(R.tambahBulan('2026-12-01', 30), '2029-06-01');
  const ubiJalar = R.jadwalTanam({ komoditas: { nama: 'Ubi jalar', umur_panen: { min: 3.5, max: 5, satuan: 'bulan' } }, tanam: '2026-12-01' });
  const p = ubiJalar.kegiatan.find((e) => e.jenis === 'panen');
  assert.deepEqual([p.dari, p.sampai], ['2027-03-16', '2027-05-01']);
});

test('uraiWaktu: satuan tanpa acuan, tabur, bulan sebelum tanam; frekuensi dan acuan lain diabaikan', () => {
  const sl = (t) => R.uraiWaktu(t).selang.map((x) => [x.dari, x.sampai, x.unit]);
  assert.deepEqual(sl('Awal berbunga (±6–8 minggu)'), [[42, 56, 'hari']]);
  assert.deepEqual(sl('3–4 minggu (setelah penjarangan)'), [[21, 28, 'hari']]);
  assert.deepEqual(sl('Umur 1–1,5 bulan'), [[1, 1.5, 'bulan']]);
  assert.deepEqual(sl('±1 minggu sebelum tabur'), [[-7, -7, 'hari']]);
  assert.deepEqual(sl('1–2 bulan sebelum tanam'), [[-2, -1, 'bulan']]);
  assert.deepEqual(sl('Saat tanam – 7 hari'), [[0, 7, 'hari']]);
  assert.deepEqual(sl('Saat tanam dan 30 HST'), [[0, 0, 'hari'], [30, 30, 'hari']]);
  assert.deepEqual(sl('1/3 dosis pada 7 HST'), [[7, 7, 'hari']]);
  for (const t of ['TBM, tiap 3–4 bulan', '±1 bulan setelah tunas', '2 minggu sekali', 'TBM (tahun 1–5)', 'Selama 2 minggu']) assert.deepEqual(sl(t), [], t);
  assert.equal(R.uraiWaktu('Saat membuat guludan').sebelum, true);
  assert.equal(R.uraiWaktu('Saat membuat alur tanam').sebelum, true);
  // Teks dengan beberapa waktu: label umur memakai satuan angka aslinya (MST, bukan HST).
  const j = R.jadwalTanam({ komoditas: { nama: 'Uji', pupuk: { jadwal: [{ waktu: '2 dan 4 MST', rincian: '' }] } }, tanam: '2026-01-01' });
  assert.deepEqual(j.kegiatan.filter((e) => e.jenis === 'pupuk').map((e) => [e.dari, e.umur]), [['2026-01-15', '2 MST'], ['2026-01-29', '4 MST']]);
});

test('fmtIsian membaca teks parameter URL seperti isian; fmtUrl bolak-balik', async () => {
  const C = await import('../core.js');
  const { parseAngka } = await import('../../agro.js');
  assert.equal(C.fmtIsian('1.000'), '1.000');
  assert.equal(C.fmtIsian('1000'), '1.000');
  assert.equal(C.fmtIsian('2,5'), '2,5');
  assert.equal(C.fmtIsian('0.5'), '0,5');
  assert.equal(C.fmtIsian(1250.5), '1.250,5');
  assert.equal(C.fmtIsian('2-3'), '2-3');
  assert.equal(C.fmtIsian([2, 3]), '2–3');
  for (const x of [0.046875, 1250.5, 64.02, 0.000001, 1000000, 2500000]) assert.equal(parseAngka(C.fmtUrl(x)), x);
});

test('konversi luas: nilai kecil tetap bermakna', async () => {
  const { tampil } = await import('../konversi-luas.js');
  assert.equal(tampil(0.017507), '0,01751');
  assert.equal(tampil(0.01), '0,01');
  assert.equal(tampil(0.6), '0,6');
  assert.equal(tampil(714.2857), '714,3');
  assert.equal(tampil(10000), '10.000');
  assert.equal(tampil(0), '0');
});

test('preset bersumber: nilai dalam rentang wajar dan lengkap', () => {
  for (const x of PR.KC_FAO56) for (const key of ['ini', 'tengah', 'akhir']) {
    const v = Array.isArray(x[key]) ? x[key] : [x[key]];
    assert.ok(v.every((n) => n > 0 && n <= 1.3), `${x.id}.${key}`);
  }
  for (const b of PR.BAHAN_KOMPOS) {
    assert.ok(b.ka >= 0 && b.ka < 100 && b.c > 0 && b.c <= 60 && b.n > 0 && b.n < 10, b.id);
    assert.ok(Array.isArray(b.sumber) && b.sumber.every((s) => PR.SUMBER[s]), `sumber ${b.id}`);
  }
  assert.deepEqual(PR.KAPUR.map((x) => x.cce), [100, 109, 136, 179]);
  assert.deepEqual(PR.EFISIENSI_IRIGASI.map((x) => x.persen), [60, 75, 90]);
  assert.equal(PR.RENDEMEN_BERAS, 64.02);
  assert.equal(PR.KONVERSI_GKP_GKG_BPS, 83.38); // BPS, Konversi Gabah ke Beras (SKGB) 2018, angka nasional
  assert.equal(PR.ANGKA_BENTUK, 0.7);
  // Pilihan faktor kapur hanya yang bersumber (1 × setara Al-dd; 1,5 × Kamprath). Faktor lain diisi sendiri.
  assert.deepEqual(PR.FAKTOR_KAPUR.map((x) => x.nilai), [1, 1.5]);
  for (const k of ['hpp', 'het', 'bpsKa', 'bpsKonversi', 'permenlhk23', 'angkaBentuk', 'p14', 'alberta']) assert.ok(PR.SUMBER[k], `SUMBER.${k}`);
  for (const id of ['kebutuhan-tanam', 'populasi-tanaman', 'jadwal-tanam', 'kebutuhan-air', 'dosis-pupuk', 'kebutuhan-kapur', 'kompos-cn', 'larutan-semprot', 'ubinan', 'kadar-air', 'usaha-tani', 'bibit-pohon', 'volume-kayu', 'konversi-luas']) assert.ok(PR.BAWAAN[id], id);
  assert.equal(fmtRentang([0.9, 0.6], 2, 2), '0,90–0,60');
});
