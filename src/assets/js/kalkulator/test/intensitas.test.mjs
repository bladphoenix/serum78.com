// Uji rumus intensitas serangan OPT (rumus.js) dan contoh halaman intensitas-serangan.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { intensitasMutlak, intensitasSkor, kategoriSerangan, desimalPersen } from '../rumus.js';
import { BAWAAN, KATEGORI_SERANGAN, SKALA_SKOR, UNIT_PENGAMATAN, SUMBER } from '../preset.js';
import { fmt } from '../../agro.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');
const dekat = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);

test('intensitasMutlak: I = n ÷ N × 100%', () => {
  const r = intensitasMutlak({ n: 8, N: 50 });
  assert.equal(r.persen, 16);
  assert.equal(r.sehat, 42);
  assert.equal(intensitasMutlak({ n: 0, N: 20 }).persen, 0);
  assert.equal(intensitasMutlak({ n: 20, N: 20 }).persen, 100);
  dekat(intensitasMutlak({ n: 1, N: 3 }).persen, 100 / 3);
  for (const salah of [{ n: 5, N: 0 }, { n: -1, N: 10 }, { n: 11, N: 10 }, { n: NaN, N: 10 }, { n: 1, N: null }, {}]) {
    assert.equal(intensitasMutlak(salah), null, JSON.stringify(salah));
  }
});

test('intensitasSkor: I = Σ(nᵢ × vᵢ) ÷ (Z × N) × 100% untuk skala 0–4 dan 0–5', () => {
  const r = intensitasSkor({ jumlah: [5, 6, 7, 4, 3], skorMaks: 4 });
  assert.equal(r.Z, 4);
  assert.equal(r.N, 25);
  assert.equal(r.jumlahNilai, 44);
  assert.equal(r.persen, 44);
  assert.equal(r.bergejala, 20);
  assert.equal(r.persenBergejala, 80);
  assert.deepEqual(r.baris.map((b) => b.nv), [0, 6, 14, 12, 12]);
  dekat(r.baris.reduce((s, b) => s + b.persenUnit, 0), 100);
  const r5 = intensitasSkor({ jumlah: [10, 0, 0, 0, 0, 10], skorMaks: 5 });
  assert.equal(r5.persen, 50);
  assert.equal(r5.persenBergejala, 50);
  dekat(intensitasSkor({ jumlah: [2, 3, 0, 1, 0, 4], skorMaks: 5 }).persen, (3 + 3 + 20) * 100 / (5 * 10));
  assert.equal(intensitasSkor({ jumlah: [7, 0, 0, 0, 0], skorMaks: 4 }).persen, 0);
  assert.equal(intensitasSkor({ jumlah: [0, 0, 0, 0, 9], skorMaks: 4 }).persen, 100);
  // Intensitas tidak mutlak ≤ persentase unit bergejala.
  for (const j of [[5, 6, 7, 4, 3], [0, 9, 0, 0, 0], [1, 0, 0, 0, 1], [3, 3, 3, 3, 3]]) {
    const x = intensitasSkor({ jumlah: j, skorMaks: 4 });
    assert.ok(x.persen <= x.persenBergejala + 1e-9, JSON.stringify(j));
  }
  for (const salah of [
    { jumlah: [1, 2, 3], skorMaks: 4 }, { jumlah: [0, 0, 0, 0, 0], skorMaks: 4 }, { jumlah: [1, -1, 0, 0, 0], skorMaks: 4 },
    { jumlah: [1, 2], skorMaks: 0 }, { jumlah: null, skorMaks: 4 }, { jumlah: [1, NaN, 0, 0, 0], skorMaks: 4 }
  ]) assert.equal(intensitasSkor(salah), null, JSON.stringify(salah));
});

test('kategoriSerangan: batas atas inklusif menurut Juknis Ditlin TP 2018', () => {
  const id = (p) => (kategoriSerangan(p) || {}).id;
  assert.equal(id(0), 'nihil');
  assert.deepEqual([0.01, 25, 25.01, 50, 50.0001, 85, 85.01, 100].map(id), ['ringan', 'ringan', 'sedang', 'sedang', 'berat', 'berat', 'puso', 'puso']);
  assert.equal(kategoriSerangan(intensitasMutlak({ n: 1, N: 4 }).persen).id, 'ringan', '25% tepat');
  assert.equal(kategoriSerangan(intensitasMutlak({ n: 17, N: 20 }).persen).id, 'berat', '85% tepat');
  assert.equal(kategoriSerangan(intensitasSkor({ jumlah: [1, 0, 0, 1], skorMaks: 3 }).persen).id, 'sedang', '50% tepat');
  for (const x of [-1, 100.5, NaN, Infinity, null, undefined]) assert.equal(kategoriSerangan(x), null, String(x));
  assert.deepEqual(KATEGORI_SERANGAN.map((k) => k.maks), [25, 50, 85, null]);
  assert.deepEqual(KATEGORI_SERANGAN.map((k) => k.nama), ['Ringan', 'Sedang', 'Berat', 'Puso']);
  assert.deepEqual(SKALA_SKOR, [4, 5]);
  assert.ok(UNIT_PENGAMATAN.includes(BAWAAN['intensitas-serangan'].unit));
  assert.ok(SUMBER.juknisOpt.includes('2018') && SUMBER.townsend.includes('1943'));
});

// Diperiksa reviu 2026-11-19 pada PDF Raihan dkk. (2023) AGRICA 16(2): 164–172, Tabel 1 "Kriteria Penilaian Intensitas
// Serangan Hama" (Direktorat Perlindungan Tanaman Pangan, 2018): I ≤ 25% ringan; 25 < I ≤ 50% sedang; 50 < I ≤ 85% berat;
// I > 85% puso. Rumus mutlak di sumber yang sama: banyak contoh rusak mutlak ÷ banyak contoh diamati × 100%.
test('desimalPersen: angka intensitas yang tampil tidak bertentangan dengan kategorinya', () => {
  const baca = (t) => Number(t.replace(/\./g, '').replace(',', '.'));
  const tampil = (p) => fmt(p, desimalPersen(p));
  assert.equal(desimalPersen(16), 2);
  assert.equal(desimalPersen(44), 2);
  assert.equal(desimalPersen(25), 2, 'tepat 25% tetap "25" (Ringan)');
  assert.equal(tampil(25.004), '25,004', 'Sedang, jangan tampil "25"');
  assert.equal(tampil(24.996), '24,996');
  assert.equal(tampil(0.004), '0,004', 'ada serangan, jangan tampil "0"');
  assert.equal(tampil(85.0000001), '85,0000001');
  assert.equal(desimalPersen(50 + 1e-12), 2, 'selisih galat pembulatan dianggap tepat di batas');
  assert.equal(desimalPersen(NaN), 2);
  // Sapuan: semua n/N di sekitar batas 0, 25, 50, 85% untuk N = 1…5000 dan skor 0–4/0–5.
  let n0 = 0;
  for (let N = 1; N <= 5000; N++) {
    for (const b of [0, 25, 50, 85]) {
      const tengah = Math.floor(b * N / 100);
      for (const n of [tengah - 1, tengah, tengah + 1]) {
        if (n < 0 || n > N) continue;
        const p = intensitasMutlak({ n, N }).persen;
        const kat = kategoriSerangan(p).id;
        const katTampil = kategoriSerangan(baca(tampil(p))).id;
        assert.equal(katTampil, kat, `n=${n}, N=${N}: ${p}% tampil "${tampil(p)}%"`);
        n0++;
      }
    }
  }
  // Skor: Σ(n × v) = 6.668, Z × N = 26.668 → 25,0037…% (Sedang) — dulu tampil "25% → kategori Sedang (> 25–50%)".
  const s = intensitasSkor({ jumlah: [5000, 0, 0, 0, 1667], skorMaks: 4 });
  assert.equal(kategoriSerangan(s.persen).id, 'sedang');
  assert.equal(tampil(s.persen), '25,004');
  assert.ok(n0 > 50000);
});

test('contoh halaman intensitas-serangan cocok dengan kalkulator', () => {
  const html = fs.readFileSync(path.join(ROOT, 'src', 'content', 'kalkulator', 'intensitas-serangan.html'), 'utf8');
  const memuat = (t) => assert.ok(html.includes(t), `halaman intensitas-serangan tidak memuat "${t}"`);
  const b = BAWAAN['intensitas-serangan'];
  const m = intensitasMutlak({ n: b.n, N: b.total });
  const km = kategoriSerangan(m.persen);
  memuat(`I = ${fmt(b.n, 0)} ÷ ${fmt(b.total, 0)} × 100% = ${fmt(m.persen, 2)}% → kategori ${km.nama}`);
  memuat(`= ${fmt(m.sehat, 0)} ${b.unit}`);
  memuat(`dari ${fmt(b.total, 0)} ${b.unit} cabai yang diamati, ${fmt(b.n, 0)} ${b.unit} layu`);
  const s = intensitasSkor({ jumlah: b.skor, skorMaks: b.skala });
  const ks = kategoriSerangan(s.persen);
  for (const r of s.baris) memuat(`<tr><th scope="row">${r.skor}</th><td class="num">${fmt(r.n, 0)}</td><td class="num">${fmt(r.nv, 0)}</td></tr>`);
  memuat(`<td class="num">${fmt(s.N, 0)}</td><td class="num">${fmt(s.jumlahNilai, 0)}</td>`);
  memuat(`I = ${fmt(s.jumlahNilai, 0)} ÷ (${b.skala} × ${fmt(s.N, 0)}) × 100% = ${fmt(s.jumlahNilai, 0)} ÷ ${fmt(b.skala * s.N, 0)} × 100% = ${fmt(s.persen, 2)}% → kategori ${ks.nama}`);
  memuat(`= ${fmt(s.bergejala, 0)} dari ${fmt(s.N, 0)} = ${fmt(s.persenBergejala, 2)}%`);
  for (const k of KATEGORI_SERANGAN) memuat(`<tr><th scope="row">${k.nama}</th><td>${k.teks.replace('>', '&gt;')}</td></tr>`);
});
