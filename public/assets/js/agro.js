// agro.js — rumus agronomi bersama (dipakai build Node DAN browser).
// Modul ES murni tanpa DOM. Semua satuan dijelaskan pada setiap fungsi.

/** Faktor konversi oksida → unsur (berdasarkan massa atom). */
export const FAKTOR = {
  P2O5_ke_P: 0.4364,
  P_ke_P2O5: 2.2914,
  K2O_ke_K: 0.8301,
  K_ke_K2O: 1.2046,
  CaO_ke_Ca: 0.7147,
  Ca_ke_CaO: 1.3992,
  MgO_ke_Mg: 0.6030,
  Mg_ke_MgO: 1.6582,
  CaCO3_ke_CaO: 0.5603,
  CaO_ke_CaCO3: 1.7848,
  MgO_ke_CaCO3: 2.4836,
  SiO2_ke_Si: 0.4675,
  Si_ke_SiO2: 2.1393,
  SO3_ke_S: 0.4005,
  S_ke_SO3: 2.4971,
  SO4_ke_S: 0.3338,
  NO3_ke_N: 0.2259,
  NH4_ke_N: 0.7765
};

/** Label hara untuk tampilan (oksida mengikuti kebiasaan label pupuk Indonesia). */
export const LABEL_HARA = {
  N: 'N', P2O5: 'P₂O₅', K2O: 'K₂O', S: 'S', Ca: 'Ca', CaO: 'CaO', Mg: 'Mg', MgO: 'MgO',
  B: 'B', Zn: 'Zn', Cu: 'Cu', Fe: 'Fe', Mn: 'Mn', Mo: 'Mo', Cl: 'Cl', Na: 'Na', Si: 'Si', SiO2: 'SiO₂',
  C_organik: 'C-organik', CN: 'C/N', Al: 'Al', CaCO3: 'CaCO₃'
};

export const URUTAN_HARA = ['N', 'P2O5', 'K2O', 'S', 'CaO', 'Ca', 'MgO', 'Mg', 'SiO2', 'Si', 'B', 'Zn', 'Cu', 'Fe', 'Mn', 'Mo', 'Cl', 'Na', 'C_organik', 'CN'];

/** [min,max] dari angka atau array. */
export function rentang(v) {
  if (v === null || v === undefined || v === '') return null;
  if (Array.isArray(v)) {
    if (!v.length) return null;
    const a = Number(v[0]);
    const b = Number(v.length > 1 ? v[1] : v[0]);
    return Number.isFinite(a) && Number.isFinite(b) ? [a, b] : null;
  }
  const n = Number(v);
  return Number.isFinite(n) ? [n, n] : null;
}

export function tengah(v) {
  const r = rentang(v);
  return r ? (r[0] + r[1]) / 2 : null;
}

/** Jarak pola tanam dalam cm (menerima jarak_cm atau jarak_m). */
function jarakCm(pola) {
  if (Array.isArray(pola.jarak_cm)) return pola.jarak_cm.map(Number);
  if (Array.isArray(pola.jarak_m)) return pola.jarak_m.map((x) => Number(x) * 100);
  return null;
}

function lorongCm(pola) {
  if (pola.lorong_cm !== undefined) return Number(pola.lorong_cm);
  if (pola.lorong_m !== undefined) return Number(pola.lorong_m) * 100;
  return null;
}

/**
 * Jumlah titik tanam (rumpun/lubang/pohon) per m² untuk satu pola tanam.
 * tipe:
 *  - "persegi"   : jarak [a, b] → 10.000 / (a × b)          (a, b dalam cm)
 *  - "segitiga"  : jarak [s]    → 10.000 / (s² × sin 60°)   (segitiga sama sisi)
 *  - "legowo" / "baris-ganda": k baris per unit, jarak antarbaris dalam unit a,
 *                  jarak dalam baris b (atau dalam_baris_cm per baris), lorong L
 *                  → Σ(100 / bᵢ) × 100 / ((k − 1)·a + L)
 * Jika pola.populasi_ha ada, nilai itu yang dipakai (sumber resmi lebih diutamakan).
 */
export function populasiPerM2(pola) {
  if (!pola) return null;
  if (pola.populasi_ha !== undefined && pola.populasi_ha !== null) return Number(pola.populasi_ha) / 10000;
  return populasiPerM2Rumus(pola);
}

/** Sama seperti populasiPerM2 tetapi selalu dari rumus (untuk pemeriksaan silang). */
export function populasiPerM2Rumus(pola) {
  const j = jarakCm(pola);
  const tipe = pola.tipe || 'persegi';
  if (tipe === 'persegi') {
    if (!j || j.length < 1) return null;
    const a = j[0];
    const b = j.length > 1 ? j[1] : j[0];
    if (!(a > 0 && b > 0)) return null;
    return 10000 / (a * b);
  }
  if (tipe === 'segitiga') {
    if (!j || !(j[0] > 0)) return null;
    return 10000 / (j[0] * j[0] * Math.sqrt(3) / 2);
  }
  if (tipe === 'legowo' || tipe === 'baris-ganda') {
    const k = Number(pola.baris_per_unit || 2);
    const a = j ? j[0] : null;
    const L = lorongCm(pola);
    let perRow = null;
    if (Array.isArray(pola.dalam_baris_cm) && pola.dalam_baris_cm.length) {
      perRow = pola.dalam_baris_cm.map(Number);
    } else if (j && j.length > 1) {
      perRow = Array.from({ length: k }, () => j[1]);
    }
    if (!(k >= 1 && a >= 0 && L > 0 && perRow && perRow.every((b) => b > 0))) return null;
    const lebarUnit = (k - 1) * a + L; // cm
    const titikPerMeterBaris = perRow.reduce((s, b) => s + 100 / b, 0);
    return titikPerMeterBaris * 100 / lebarUnit;
  }
  return null;
}

export function populasiPerHa(pola) {
  const p = populasiPerM2(pola);
  return p === null ? null : p * 10000;
}

/** Luas lahan yang "ditempati" satu titik tanam (m²). */
export function luasPerTitikM2(pola) {
  const p = populasiPerM2(pola);
  return p ? 1 / p : null;
}

/** kg/ha → g/m² (1 kg/ha = 0,1 g/m²). */
export function kgHaKeGM2(kgHa) {
  return kgHa === null || kgHa === undefined ? null : Number(kgHa) / 10;
}

/** t/ha → kg/m² (1 t/ha = 0,1 kg/m²). */
export function tHaKeKgM2(tHa) {
  return tHa === null || tHa === undefined ? null : Number(tHa) / 10;
}

/** Dosis per ha (kg) → gram per tanaman. */
export function kgHaKeGPerTanaman(kgHa, populasiHa) {
  if (!populasiHa) return null;
  return Number(kgHa) * 1000 / populasiHa;
}

/** Dosis per tanaman (g) → kg per ha. */
export function gPerTanamanKeKgHa(g, populasiHa) {
  return Number(g) * populasiHa / 1000;
}

/**
 * Ubah satu entri dosis pupuk ke kg/ha (rentang).
 * entri: { dosis: [min,max], satuan: "kg/ha" | "t/ha" | "g/tanaman" | "g/pohon" | "kg/pohon" |
 *          "g/pohon/tahun" | "kg/pohon/tahun" | "g/m2" | "kg/lubang" | "g/lubang" }
 * Untuk satuan per tanaman/pohon/lubang dibutuhkan populasi per ha.
 */
export function dosisKeKgHa(entri, populasiHa) {
  const r = rentang(entri && entri.dosis);
  if (!r) return null;
  const s = String(entri.satuan || 'kg/ha').toLowerCase().replace(/\s+/g, '').replace('²', '2');
  const k = (f) => [r[0] * f, r[1] * f];
  if (s === 'kg/ha' || s === 'kg/ha/tahun' || s === 'kg/ha/musim') return k(1);
  if (s === 't/ha' || s === 'ton/ha' || s === 't/ha/tahun') return k(1000);
  if (s === 'g/m2') return k(10);
  if (s === 'kg/m2') return k(10000);
  const perTitik = /^(g|kg)\/(tanaman|pohon|lubang|rumpun|batang|tiang)(\/(tahun|musim|aplikasi))?$/.exec(s);
  if (perTitik) {
    if (!populasiHa) return null;
    const gram = perTitik[1] === 'kg' ? 1000 : 1;
    return k(gram * populasiHa / 1000);
  }
  return null;
}

/**
 * Hara (kg) yang dikandung sejumlah pupuk (kg).
 * kandungan: { N: 46 } dalam persen; nilai boleh angka atau [min,max] (dipakai nilai tengah).
 */
export function haraDariPupuk(kandungan, kgPupuk) {
  const out = {};
  if (!kandungan) return out;
  for (const [h, v] of Object.entries(kandungan)) {
    const pct = tengah(v);
    if (pct === null || h === 'CN' || h === 'C_organik' || h === 'kadar_air') continue;
    out[h] = kgPupuk * pct / 100;
  }
  return out;
}

/** Berapa kg pupuk untuk memberi X kg hara tertentu. */
export function pupukUntukHara(kandunganPersen, kgHara) {
  const p = tengah(kandunganPersen);
  if (!p) return null;
  return kgHara * 100 / p;
}

/**
 * Kebutuhan kapur (t CaCO₃/ha) dari Al-dd (metode Kamprath):
 *  kebutuhan (me/100 g) = faktor × Al-dd ; faktor umum 1,5 (tanaman peka 2).
 *  1 me CaCO₃/100 g = 50 mg/100 g = 0,05 % bobot tanah.
 *  bobot tanah (t/ha) = kedalaman (cm) × BD (g/cm³) × 100.
 */
export function kebutuhanKapurAlDd({ alDd, faktor = 1.5, kedalamanCm = 20, bd = 1.0, kemurnianPersen = 100 }) {
  const meKapur = faktor * alDd;
  const bobotTanahT = kedalamanCm * bd * 100; // t/ha
  const caco3 = meKapur * 0.0005 * bobotTanahT; // t CaCO3/ha (0,05 % per me)
  return caco3 * 100 / kemurnianPersen;
}

/** Bobot setelah perubahan kadar air: W2 = W1 × (100 − KA1) / (100 − KA2). */
export function koreksiKadarAir(bobot, kaAwal, kaAkhir) {
  return bobot * (100 - kaAwal) / (100 - kaAkhir);
}

/** Produktivitas (t/ha) dari hasil ubinan (kg) pada luas ubinan (m²). */
export function produktivitasUbinan(kgUbinan, luasUbinanM2) {
  if (!(luasUbinanM2 > 0)) return null;
  return kgUbinan / luasUbinanM2 * 10; // kg/m² × 10.000 / 1.000
}

/** Volume batang berdiri (m³): 0,25·π·(D/100)²·T·f — D cm, T m, f angka bentuk. */
export function volumePohon(dCm, tM, f = 0.7) {
  const d = dCm / 100;
  return 0.25 * Math.PI * d * d * tM * f;
}

/** Volume kayu bulat rumus Brereton/Huber (m³): 0,7854·D²·L/10.000 — D cm rata-rata, L m. */
export function volumeKayuBulat(dCm, panjangM) {
  return 0.7854 * dCm * dCm * panjangM / 10000;
}

/** Konversi luas antar satuan; tabel = { kode: m² per satuan }. */
export function konversiLuas(nilai, dari, ke, tabel) {
  if (!tabel || !tabel[dari] || !tabel[ke]) return null;
  return nilai * tabel[dari] / tabel[ke];
}

export const SATUAN_LUAS_DASAR = { m2: 1, are: 100, ha: 10000, km2: 1e6 };

/** Parse angka gaya Indonesia: "1.250,5" / "1250.5" / "12,5" → Number. */
export function parseAngka(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').trim().replace(/\s/g, '');
  if (!s) return NaN;
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (hasComma) {
    s = s.replace(',', '.');
  } else if (hasDot) {
    const parts = s.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && parts[0].length <= 3 && /^\d+$/.test(parts[0]) && parts[0] !== '0')) {
      // "1.250" atau "1.250.000" → ribuan
      s = s.replace(/\./g, '');
    }
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

const _nf = new Map();
/** Format angka id-ID dengan presisi adaptif (atau maxFrac/minFrac tetap). */
export function fmt(n, maxFrac, minFrac = 0) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '–';
  const x = Math.abs(Number(n));
  let d = maxFrac;
  if (d === undefined) d = x >= 100 ? 0 : x >= 10 ? 1 : x >= 1 ? 2 : x >= 0.1 ? 2 : x === 0 ? 0 : 3;
  const m = Math.min(minFrac, d);
  const key = d + ':' + m;
  let f = _nf.get(key);
  if (!f) { f = new Intl.NumberFormat('id-ID', { maximumFractionDigits: d, minimumFractionDigits: m }); _nf.set(key, f); }
  return f.format(Number(n));
}

export function fmtRentang(r, maxFrac, minFrac = 0) {
  const x = rentang(r);
  if (!x) return '–';
  const a = fmt(x[0], maxFrac, minFrac);
  const b = fmt(x[1], maxFrac, minFrac);
  return a === b ? a : a + '–' + b;
}

/** Format jumlah benda (bibit, tanaman, butir): bulat bila ≥ 10. */
export function fmtJumlah(n) {
  const x = Math.abs(Number(n));
  if (!Number.isFinite(x)) return '–';
  return fmt(n, x >= 10 ? 0 : x >= 1 ? 1 : 2);
}

export function fmtRentangJumlah(r) {
  const x = rentang(r);
  if (!x) return '–';
  const a = fmtJumlah(x[0]);
  const b = fmtJumlah(x[1]);
  return a === b ? a : a + '–' + b;
}

/** pH dan nilai sejenis: selalu satu desimal ("5,5–7,0"). */
export function fmtPH(r) {
  return fmtRentang(r, 1, 1);
}

export function fmtRupiah(n) {
  if (!Number.isFinite(Number(n))) return '–';
  return 'Rp' + new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Math.round(Number(n)));
}
