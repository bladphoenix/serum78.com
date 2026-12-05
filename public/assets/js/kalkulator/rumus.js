// rumus.js — fungsi murni kalkulator Serum78 (tanpa DOM; dipakai browser dan uji node --test).
// Rumus inti (populasi, dosis, hara, kapur, kadar air, ubinan, volume) diambil dari ../agro.js.
import {
  populasiPerM2, dosisKeKgHa, haraDariPupuk, kebutuhanKapurAlDd, koreksiKadarAir, produktivitasUbinan,
  volumeKayuBulat, parseAngka, rentang, tengah, fmt, fmtRentang, URUTAN_HARA, LABEL_HARA
} from '../agro.js?v=bd4a9823a3';
import { BAHAN_KOMPOS, TARGET_CN, TARGET_KA, PENAMBAH_N, PENAMBAH_C, KATEGORI_SERANGAN } from './preset.js?v=bd4a9823a3';

// ------------------------------------------------------------------ rentang [min, max]
export const kaliR = (r, k) => (r ? [r[0] * k, r[1] * k] : null);
export const kaliRR = (a, b) => (a && b ? [a[0] * b[0], a[1] * b[1]] : null);
export const tambahRR = (a, b) => (a && b ? [a[0] + b[0], a[1] + b[1]] : a || b || null);

/** "2" / "2,5" / "2–3" / "2-3" / "2 sampai 3" → [min, max]; null bila tidak terbaca. */
export function parseRentang(v) {
  if (Array.isArray(v)) return rentang(v);
  if (typeof v === 'number') return Number.isFinite(v) ? [v, v] : null;
  const s = String(v ?? '').trim();
  if (!s) return null;
  const parts = s.split(/\s*(?:–|—|-|s\.?\s?d\.?|sampai|hingga)\s*/i).filter((x) => x !== '');
  if (!parts.length || parts.length > 2) return null;
  const n = parts.map(parseAngka);
  if (n.some((x) => !Number.isFinite(x))) return null;
  const a = n[0];
  const b = n.length > 1 ? n[1] : n[0];
  return a <= b ? [a, b] : [b, a];
}

// ------------------------------------------------------------------ format tampilan
/** Massa dalam kg (angka atau rentang) → "500 g" / "20–25 kg" / "12,5 t". */
export function fmtMassaKg(r) {
  const x = rentang(r);
  if (!x) return '–';
  const hi = Math.max(Math.abs(x[0]), Math.abs(x[1]));
  if (hi < 1) return `${fmtRentang([x[0] * 1000, x[1] * 1000])} g`;
  if (hi >= 10000) return `${fmtRentang([x[0] / 1000, x[1] / 1000])} t`;
  return `${fmtRentang(x)} kg`;
}

/** Volume air dalam liter → "850 L" / "5.400 L (5,4 m³)". */
export function fmtLiter(l) {
  if (!Number.isFinite(l)) return '–';
  if (Math.abs(l) >= 1000) return `${fmt(l, 0)} L (${fmt(l / 1000)} m³)`;
  return `${fmt(l)} L`;
}

// ------------------------------------------------------------------ pola tanam & populasi
export const TIPE_POLA = [
  { id: 'persegi', nama: 'Persegi / tegel (a × b)' },
  { id: 'segitiga', nama: 'Segitiga sama sisi (s)' },
  { id: 'legowo', nama: 'Jajar legowo' },
  { id: 'baris-ganda', nama: 'Baris ganda (double row)' }
];

/** Bangun objek pola (satuan cm) dari isian kustom. dalamBaris = jarak dalam baris tiap baris (opsional). */
export function polaDariIsian({ tipe = 'persegi', satuan = 'cm', a, b, lorong, k, dalamBaris } = {}) {
  const f = satuan === 'm' ? 100 : 1;
  const pola = { tipe };
  if (tipe === 'segitiga') pola.jarak_cm = [a * f];
  else pola.jarak_cm = [a * f, (b ?? a) * f];
  if (tipe === 'legowo' || tipe === 'baris-ganda') {
    pola.lorong_cm = lorong * f;
    pola.baris_per_unit = k;
    if (Array.isArray(dalamBaris) && dalamBaris.length) pola.dalam_baris_cm = dalamBaris.map((x) => x * f);
  }
  return pola;
}

/** Titik tanam per m², per ha, per luas, dan luas per titik. */
export function hitungPopulasi({ pola, luasM2 }) {
  const perM2 = populasiPerM2(pola);
  if (!(perM2 > 0)) return null;
  return { perM2, perHa: perM2 * 10000, perLuas: luasM2 > 0 ? perM2 * luasM2 : null, luasPerTitikM2: 1 / perM2 };
}

/** Ambil daftar jarak "12,5; 25; 25; 12,5" → [12.5, 25, 25, 12.5] (null bila kosong, NaN bila salah). */
export function parseDaftarAngka(teks) {
  const s = String(teks ?? '').trim();
  if (!s) return null;
  const parts = s.split(/\s*[;/|]\s*|\s+/).filter(Boolean);
  const n = parts.map(parseAngka);
  return n.some((x) => !Number.isFinite(x) || x <= 0) ? NaN : n;
}

// ------------------------------------------------------------------ satuan luas
export function luasKeM2(nilai, kode, daftar) {
  const s = (daftar || []).find((x) => x.kode === kode);
  return s && s.m2 > 0 ? nilai * s.m2 : null;
}

export function konversiLuasSemua(nilai, kode, daftar) {
  const asal = (daftar || []).find((s) => s.kode === kode);
  if (!asal || !(asal.m2 > 0)) return null;
  const m2 = nilai * asal.m2;
  return daftar.filter((s) => s.m2 > 0).map((s) => ({ ...s, nilai: m2 / s.m2 }));
}

/** Satuan hasil panen: baku + "kg per <satuan lokal>" dari satuan.json. kgM2 = kg/m² untuk 1 satuan. */
export function daftarSatuanHasil(daftarLuas) {
  const baku = [
    { kode: 't/ha', nama: 'ton per hektare (t/ha)', kgM2: 0.1 },
    { kode: 'kw/ha', nama: 'kuintal per hektare (kw/ha)', kgM2: 0.01 },
    { kode: 'kg/ha', nama: 'kilogram per hektare (kg/ha)', kgM2: 0.0001 },
    { kode: 'kg/are', nama: 'kilogram per are (kg/are)', kgM2: 0.01 },
    { kode: 'kg/m2', nama: 'kilogram per m² (kg/m²)', kgM2: 1 },
    { kode: 'g/m2', nama: 'gram per m² (g/m²)', kgM2: 0.001 }
  ];
  const lokal = (daftarLuas || []).filter((s) => !s.baku && s.m2 > 0 && !['m2', 'are', 'ha', 'km2'].includes(s.kode))
    .map((s) => ({ kode: `kg/${s.kode}`, nama: `kilogram per ${String(s.nama).toLowerCase()}`, kgM2: 1 / s.m2, lokal: s }));
  return [...baku, ...lokal];
}

export function konversiHasil(nilai, kode, daftarHasil) {
  const asal = (daftarHasil || []).find((s) => s.kode === kode);
  if (!asal) return null;
  const kgM2 = nilai * asal.kgM2;
  return daftarHasil.map((s) => ({ ...s, nilai: kgM2 / s.kgM2 }));
}

// ------------------------------------------------------------------ komoditas
export const LABEL_KELOMPOK = { pangan: 'Tanaman pangan', hortikultura: 'Hortikultura', perkebunan: 'Perkebunan' };

/** Kelompokkan komoditas yang punya pola tanam (opsional disaring) → [{ kelompok, label, items }]. */
export function kelompokKomoditas(list, saring) {
  const g = new Map(Object.keys(LABEL_KELOMPOK).map((k) => [k, []]));
  for (const k of list || []) {
    if (!k || !k.slug || !k.nama || !Array.isArray(k.pola_tanam) || !k.pola_tanam.length) continue;
    if (saring && !saring(k)) continue;
    const key = g.has(k.kelompok) ? k.kelompok : 'lainnya';
    if (!g.has(key)) g.set(key, []);
    g.get(key).push(k);
  }
  return [...g].filter(([, a]) => a.length).map(([kel, a]) => ({
    kelompok: kel, label: LABEL_KELOMPOK[kel] || 'Lainnya', items: a.sort((x, y) => x.nama.localeCompare(y.nama, 'id'))
  }));
}

export function polaDefault(k) {
  const list = (k && k.pola_tanam) || [];
  return list.find((p) => p.default) || list[0] || null;
}

const MASSA_KG = { t: 1000, ton: 1000, kw: 100, kuintal: 100, kg: 1, g: 0.001 };

/** "t/ha", "t TBS/ha/tahun", "kg/pohon/tahun" → { kg, desk, per, periode } atau null. */
export function uraiSatuanHasil(s) {
  const m = /^\s*(t|ton|kw|kuintal|kg|g)\b\s*([^/]*?)\s*\/\s*(ha|hektare|m2|m²|pohon|tanaman|rumpun|batang|lubang)\s*(?:\/\s*(tahun|musim|panen|bulan))?\s*$/i.exec(String(s || ''));
  if (!m) return null;
  const per = m[3].toLowerCase();
  return { kg: MASSA_KG[m[1].toLowerCase()], desk: m[2].trim(), per: per === 'hektare' ? 'ha' : per === 'm²' ? 'm2' : per, periode: m[4] ? m[4].toLowerCase() : null };
}

/** Jumlahkan hara dari baris pupuk { pupuk: {kandungan}, kgHa: [a,b] } → [{ kode, label, kgHa }]. */
export function totalHara(baris) {
  const lo = {};
  const hi = {};
  const tanpaData = [];
  for (const r of baris || []) {
    if (!r || !r.kgHa) continue;
    const kand = r.pupuk && r.pupuk.kandungan;
    if (!kand) { tanpaData.push(r.nama); continue; }
    const a = haraDariPupuk(kand, r.kgHa[0]);
    const b = haraDariPupuk(kand, r.kgHa[1]);
    for (const h of Object.keys(a)) { lo[h] = (lo[h] || 0) + a[h]; hi[h] = (hi[h] || 0) + b[h]; }
  }
  const urut = [...URUTAN_HARA, ...Object.keys(lo).filter((h) => !URUTAN_HARA.includes(h)).sort()];
  return { hara: urut.filter((h) => lo[h] > 0).map((h) => ({ kode: h, label: LABEL_HARA[h] || h, kgHa: [lo[h], hi[h]] })), tanpaData };
}

/**
 * Kebutuhan tanam untuk satu komoditas + pola + luas.
 * Mengembalikan titik tanam, bibit (+ sulaman), benih, pupuk per jenis, alternatif, organik, kapur,
 * total hara, perkiraan hasil, dan nilai per m².
 */
export function kebutuhanTanam({ komoditas: k = null, pola, luasM2, isi = null, sulamPersen = 0, dayaTumbuh = null, bobot1000 = null, benihKgHa = null, pupukMap = {} }) {
  const perM2 = populasiPerM2(pola);
  if (!(perM2 > 0) || !(luasM2 > 0)) return null;
  const perHa = perM2 * 10000;
  const luasHa = luasM2 / 10000;
  const titik = perM2 * luasM2;
  const isiR = rentang(isi) || rentang(pola && pola.isi_per_lubang) || [1, 1];
  const sulam = Math.max(0, Number(sulamPersen) || 0);
  const bibit = kaliR(isiR, titik);
  const sulaman = kaliR(bibit, sulam / 100);
  const bibitTotal = kaliR(bibit, 1 + sulam / 100);
  const tahunan = (k && k.tipe_tanaman === 'tahunan') || perM2 < 0.2;
  const unit = (pola && pola.satuan_tanam) || (tahunan ? 'pohon' : 'tanaman');
  const bahan = (k && k.benih && k.benih.bahan_tanam) || 'bibit';
  const catatan = [];
  const kb = (k && k.benih) || {};

  let benih = null;
  const b1000 = rentang(bobot1000) || rentang(kb.bobot_1000_butir_g);
  const kgHaData = rentang(benihKgHa) || rentang(kb.kebutuhan_kg_ha);
  const dt = Number(dayaTumbuh) > 0 ? Number(dayaTumbuh) : null;
  if (kgHaData) {
    const dtMin = Number(kb.daya_tumbuh_min_persen) > 0 ? Number(kb.daya_tumbuh_min_persen) : null;
    const faktor = dt && dtMin ? dtMin / dt : 1;
    // Anjuran benih data berlaku untuk pola acuan komoditas. Untuk pola atau isi per lubang lain, kebutuhan
    // disesuaikan dengan perbandingan jumlah bibit per m² (titik/m² × isi rata-rata) terhadap pola acuan.
    let faktorPola = 1;
    const acuan = k && !benihKgHa ? polaDefault(k) : null;
    if (acuan) {
      const pmAcuan = populasiPerM2(acuan);
      const isiAcuan = tengah(acuan.isi_per_lubang) || 1;
      const f = pmAcuan > 0 ? (perM2 * tengah(isiR)) / (pmAcuan * isiAcuan) : 1;
      if (Number.isFinite(f) && f > 0 && Math.abs(f - 1) > 1e-9) faktorPola = f;
    }
    const kgHa = kaliR(kgHaData, faktor * faktorPola);
    const kg = kaliR(kgHa, luasHa);
    benih = { cara: 'anjuran', kgHaAnjuran: kgHaData, kgHa, kg, gM2: kaliR(kgHa, 0.1), faktor, faktorPola, dtMin, koreksi: !!(dt && dtMin), butir: b1000 ? [kg[0] * 1e6 / b1000[1], kg[1] * 1e6 / b1000[0]] : null };
    if (dt && !dtMin) catatan.push('Data komoditas belum mencantumkan daya tumbuh acuan, jadi kebutuhan benih tidak dikoreksi.');
    if (faktorPola !== 1) catatan.push(`Anjuran benih ${fmtRentang(kgHaData)} kg/ha berlaku untuk pola acuan “${acuan.nama || acuan.id}”; di sini disesuaikan ×${fmt(faktorPola, 2)} menurut jumlah bibit per m² pola dan isi per lubang yang dipilih.`);
  } else if (b1000) {
    const d = dt || 100;
    const butir = kaliR(bibitTotal, 100 / d);
    const kg = [butir[0] * b1000[0] / 1e6, butir[1] * b1000[1] / 1e6];
    benih = { cara: 'populasi', kg, kgHa: kaliR(kg, 1 / luasHa), gM2: kaliR(kg, 1000 / luasM2), butir, dt: d, faktor: 1, koreksi: !!dt };
  }

  const pp = (k && k.pupuk) || {};
  const barisPupuk = (list) => (list || []).map((e) => {
    const p = e.pupuk ? pupukMap[e.pupuk] || null : null;
    const nama = e.nama || (p && p.nama) || e.pupuk || 'Pupuk';
    const kgHa = dosisKeKgHa(e, perHa);
    const dosisTeks = e.dosis !== undefined ? `${fmtRentang(e.dosis)} ${e.satuan || ''}`.trim() : '';
    if (!kgHa) return { e, slug: e.pupuk || null, nama, pupuk: p, kgHa: null, dosisTeks, waktu: e.waktu || '' };
    const total = kaliR(kgHa, luasHa);
    return {
      e, slug: e.pupuk || null, nama, pupuk: p, dosisTeks, waktu: e.waktu || '', kgHa, total,
      karung: kaliR(total, 1 / 50), gPerTitik: kaliR(kgHa, 1000 / perHa), gM2: kaliR(kgHa, 0.1)
    };
  });
  const pupuk = barisPupuk(pp.anorganik);
  const alternatif = (pp.alternatif || []).map((a) => ({ nama: a.nama || 'Alternatif', pupuk: barisPupuk(a.anorganik) }));
  const organik = barisPupuk(pp.organik);
  const kapur = pp.kapur ? { ...barisPupuk([pp.kapur])[0], syarat: pp.kapur.syarat || '' } : null;
  const th = totalHara(pupuk);
  const hara = th.hara.map((x) => ({ ...x, total: kaliR(x.kgHa, luasHa), gM2: kaliR(x.kgHa, 0.1), gPerTitik: kaliR(x.kgHa, 1000 / perHa) }));
  if (th.tanpaData.length) catatan.push(`Kandungan hara ${th.tanpaData.join(', ')} belum ada di data pupuk, jadi tidak ikut dijumlahkan.`);

  let hasil = null;
  const pot = k && k.hasil ? rentang(k.hasil.potensi) : null;
  if (pot) {
    const satuan = k.hasil.satuan || 't/ha';
    const sat = uraiSatuanHasil(satuan);
    hasil = { potensi: pot, satuan, bentuk: k.hasil.bentuk || '' };
    if (sat) {
      const pengali = sat.per === 'ha' ? luasHa : sat.per === 'm2' ? luasM2 : titik;
      hasil.totalKg = kaliR(pot, pengali * sat.kg);
      hasil.periode = sat.periode;
      hasil.desk = sat.desk;
      hasil.perM2Kg = sat.per === 'ha' ? kaliR(pot, sat.kg / 10000) : sat.per === 'm2' ? kaliR(pot, sat.kg) : kaliR(pot, sat.kg * perM2);
      hasil.perTitikKg = kaliR(hasil.perM2Kg, 1 / perM2);
    }
  }

  return {
    perM2, perHa, luasM2, luasHa, titik, isi: isiR, unit, bahan, tahunan,
    bibit, sulaman, bibitTotal, sulamPersen: sulam, benih, pupuk, alternatif, organik, kapur, hara, hasil, catatan,
    sumberPupuk: pp.sumber || ''
  };
}

// ------------------------------------------------------------------ tanggal & jadwal
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

export function isoValid(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return false;
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
const keUtc = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const dariUtc = (ms) => { const t = new Date(ms); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`; };
export const tambahHari = (iso, n) => dariUtc(keUtc(iso) + Math.round(n) * 86400000);
/** Tambah n bulan kalender; pecahan bulan (mis. 3,5) ditambahkan sebagai hari (× 30,4375 hari rata-rata per bulan). */
export function tambahBulan(iso, n) {
  const utuh = Math.trunc(n);
  const sisaHari = Math.round((n - utuh) * 30.4375);
  const [y, m, d] = iso.split('-').map(Number);
  const awal = new Date(Date.UTC(y, m - 1 + utuh, 1));
  const maks = new Date(Date.UTC(awal.getUTCFullYear(), awal.getUTCMonth() + 1, 0)).getUTCDate();
  awal.setUTCDate(Math.min(d, maks));
  const hasil = dariUtc(awal.getTime());
  return sisaHari ? tambahHari(hasil, sisaHari) : hasil;
}
export const selisihHari = (a, b) => Math.round((keUtc(b) - keUtc(a)) / 86400000);
export function fmtTanggal(iso) {
  if (!isoValid(iso)) return '–';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${BULAN[m - 1]} ${y}`;
}
export function fmtRentangTanggal(a, b) {
  if (!isoValid(a)) return '–';
  if (!isoValid(b) || a === b) return fmtTanggal(a);
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  if (y1 === y2 && m1 === m2) return `${d1}–${d2} ${BULAN[m1 - 1]} ${y1}`;
  if (y1 === y2) return `${d1} ${BULAN[m1 - 1]} – ${d2} ${BULAN[m2 - 1]} ${y1}`;
  return `${fmtTanggal(a)} – ${fmtTanggal(b)}`;
}

// kali = pengali angka mentah ke satuan dasar (hari atau bulan); label = satuan angka mentah (untuk teks umur).
// "tabur" (benih ditabur langsung) disamakan dengan tanam. polos = satuan tanpa keterangan acuan ("6–7 minggu",
// "umur ±1 bulan") yang dibaca sejak tanam, kecuali bila berupa frekuensi/durasi atau mengacu peristiwa lain.
const SATUAN_WAKTU = [
  [/^(hst|hari setelah (tanam|tabur))$/, { basis: 'tanam', kali: 1, unit: 'hari', label: 'HST' }],
  [/^(hss|hari setelah semai)$/, { basis: 'semai', kali: 1, unit: 'hari', label: 'HSS' }],
  [/^(mst|minggu setelah (tanam|tabur))$/, { basis: 'tanam', kali: 7, unit: 'hari', label: 'MST' }],
  [/^(mss|minggu setelah semai)$/, { basis: 'semai', kali: 7, unit: 'hari', label: 'MSS' }],
  [/^(bst|bulan setelah (tanam|tabur))$/, { basis: 'tanam', kali: 1, unit: 'bulan', label: 'BST' }],
  [/^bulan setelah semai$/, { basis: 'semai', kali: 1, unit: 'bulan', label: 'bulan setelah semai' }],
  [/^hari sebelum (tanam|tabur)$/, { basis: 'tanam', kali: -1, unit: 'hari', label: 'hari sebelum tanam' }],
  [/^minggu sebelum (tanam|tabur)$/, { basis: 'tanam', kali: -7, unit: 'hari', label: 'minggu sebelum tanam' }],
  [/^bulan sebelum (tanam|tabur)$/, { basis: 'tanam', kali: -1, unit: 'bulan', label: 'bulan sebelum tanam' }],
  [/^hari sebelum semai$/, { basis: 'semai', kali: -1, unit: 'hari', label: 'hari sebelum semai' }],
  [/^minggu sebelum semai$/, { basis: 'semai', kali: -7, unit: 'hari', label: 'minggu sebelum semai' }],
  [/^hari$/, { basis: 'tanam', kali: 1, unit: 'hari', label: 'HST', polos: true }],
  [/^minggu$/, { basis: 'tanam', kali: 7, unit: 'hari', label: 'MST', polos: true }],
  [/^bulan$/, { basis: 'tanam', kali: 1, unit: 'bulan', label: 'BST', polos: true }]
];
const RE_WAKTU = /(\d+(?:[.,]\d+)?)(?:\s*(?:–|—|-|s\.?\s?d\.?|sampai|hingga)\s*(\d+(?:[.,]\d+)?))?|\b(HST|HSS|MST|MSS|BST|(?:hari|minggu|bulan)\s+(?:setelah|sebelum)\s+(?:tanam|tabur|semai)|hari|minggu|bulan|tahun)\b/gi;
const RE_SEBELUM = /sebelum (tanam|tabur|semai)|pengolahan tanah|olah tanah|persiapan lahan|(membuat|pembuatan) (alur|guludan|bedengan|lubang)/i;

/**
 * Urai teks waktu seperti "7–10 HST", "21 HST", "2 MST", "3 kali: 7–10, 21–28, 35–42 HST", "Saat tanam",
 * "Awal berbunga (±6–8 minggu)", "1–2 bulan sebelum tanam".
 * → { selang: [{ dari, sampai, basis: 'tanam'|'semai', unit: 'hari'|'bulan', label }], sebelum, teks }
 */
export function uraiWaktu(teks) {
  const s = String(teks || '');
  const out = { selang: [], sebelum: RE_SEBELUM.test(s), teks: s };
  const tunda = [];
  RE_WAKTU.lastIndex = 0;
  let m;
  while ((m = RE_WAKTU.exec(s))) {
    if (m[3]) {
      const key = m[3].toLowerCase().replace(/\s+/g, ' ');
      const def = SATUAN_WAKTU.find(([re]) => re.test(key));
      let pakai = !!def && tunda.length > 0;
      if (pakai && def[1].polos) {
        // Abaikan frekuensi/durasi ("tiap 3–4 bulan", "selama 2 minggu", "2 minggu sekali") dan acuan lain ("1 bulan setelah tunas").
        const awal = tunda[0].i;
        const sebelumnya = s.slice(Math.max(0, awal - 16), awal);
        const sesudahnya = s.slice(RE_WAKTU.lastIndex, RE_WAKTU.lastIndex + 16);
        if (/\b(tiap|setiap|selama|interval|per)\s*[±~]?\s*$/i.test(sebelumnya) || /^\s*(setelah|sesudah|sebelum|sekali|lagi|kemudian)\b/i.test(sesudahnya)) pakai = false;
      }
      if (pakai) {
        for (const { a, b } of tunda) {
          const x = a * def[1].kali;
          const y = b * def[1].kali;
          out.selang.push({ dari: Math.min(x, y), sampai: Math.max(x, y), basis: def[1].basis, unit: def[1].unit, label: def[1].label, mentah: [a, b] });
        }
      }
      tunda.length = 0;
      continue;
    }
    if (s[m.index - 1] === '/') continue; // penyebut pecahan, mis. "1/3 urea"
    const setelah = s.slice(RE_WAKTU.lastIndex, RE_WAKTU.lastIndex + 10);
    if (/^\s*(kali\b|x\b|%|kg\b|g\b|gram|cm\b|mm\b|ml\b|l\b|liter|butir|batang|ton\b|t\b|m\b|\/)/i.test(setelah)) continue;
    const a = parseAngka(m[1]);
    const b = m[2] ? parseAngka(m[2]) : a;
    if (Number.isFinite(a) && Number.isFinite(b)) tunda.push(a <= b ? { a, b, i: m.index } : { a: b, b: a, i: m.index });
  }
  if (/(saat|waktu|pada|bersamaan(\s+dengan)?)\s+tanam/i.test(s)) {
    if (out.selang.length && /(saat|waktu|pada)\s+tanam\s*(s\.?\s?d\.?|sampai|hingga|–|-)/i.test(s)) out.selang[0].dari = 0;
    else if (!out.selang.some((x) => x.basis === 'tanam' && x.dari <= 0 && x.sampai >= 0)) out.selang.unshift({ dari: 0, sampai: 0, basis: 'tanam', unit: 'hari', label: 'HST', mentah: [0, 0] });
  }
  if (!out.selang.length && /(saat|waktu)\s+semai/i.test(s)) out.selang.push({ dari: 0, sampai: 0, basis: 'semai', unit: 'hari', label: 'HSS', mentah: [0, 0] });
  if (out.selang.length) out.sebelum = out.selang.every((x) => x.sampai < 0);
  return out;
}

/** Kegiatan pemeliharaan opsional di data komoditas (penyiangan dsb.). */
export function jadwalPemeliharaan(k) {
  const out = [];
  const tambah = (v, kegiatan) => {
    if (!v) return;
    if (typeof v === 'string') { out.push({ kegiatan, waktu: v, rincian: '' }); return; }
    if (Array.isArray(v)) {
      for (const x of v) {
        if (typeof x === 'string') out.push({ kegiatan, waktu: x, rincian: '' });
        else if (x && (x.waktu || x.rincian)) out.push({ kegiatan: x.kegiatan || kegiatan, waktu: x.waktu || '', rincian: x.rincian || '' });
      }
    }
  };
  if (!k) return out;
  tambah(k.penyiangan, 'Penyiangan');
  tambah(k.jadwal_pemeliharaan, 'Pemeliharaan');
  if (k.pemeliharaan && typeof k.pemeliharaan === 'object') {
    tambah(k.pemeliharaan.penyiangan, 'Penyiangan');
    tambah(k.pemeliharaan.jadwal, 'Pemeliharaan');
  }
  return out;
}

const URUT_JENIS = { semai: 0, tanam: 1, pupuk: 2, pemeliharaan: 3, panen: 4 };

/** Agenda budidaya dari data komoditas + tanggal tanam (ISO) dan tanggal semai (opsional). */
export function jadwalTanam({ komoditas: k, tanam, semai = null }) {
  if (!k || !isoValid(tanam)) return null;
  const adaSemai = isoValid(semai);
  const catatan = [];
  const kegiatan = [];
  if (adaSemai) kegiatan.push({ jenis: 'semai', kegiatan: 'Semai benih', rincian: (k.benih && k.benih.persemaian) || '', dari: semai, sampai: semai, umur: '0 HSS' });
  kegiatan.push({ jenis: 'tanam', kegiatan: (k.benih && k.benih.persemaian) ? 'Tanam (pindah bibit)' : 'Tanam', rincian: '', dari: tanam, sampai: tanam, umur: '0 HST' });
  if (adaSemai && selisihHari(semai, tanam) < 0) catatan.push('Tanggal semai sesudah tanggal tanam — periksa kembali.');

  const tambah = (jenis, nama, rincian, waktu) => {
    const w = uraiWaktu(waktu);
    if (!w.selang.length) {
      kegiatan.push({ jenis, kegiatan: nama, rincian, teksWaktu: waktu, dari: null, sampai: null, sebelum: w.sebelum, umur: waktu || '–' });
      return;
    }
    for (const sl of w.selang) {
      const dasar = sl.basis === 'semai' ? (adaSemai ? semai : null) : tanam;
      const umur = w.selang.length === 1 ? waktu : `${fmtRentang(sl.mentah)} ${sl.label}`;
      if (!dasar) {
        kegiatan.push({ jenis, kegiatan: nama, rincian, teksWaktu: waktu, dari: null, sampai: null, sebelum: false, umur, butuhSemai: true });
        continue;
      }
      const f = sl.unit === 'bulan' ? tambahBulan : tambahHari;
      kegiatan.push({ jenis, kegiatan: nama, rincian, teksWaktu: waktu, dari: f(dasar, sl.dari), sampai: f(dasar, sl.sampai), sebelum: sl.sampai < 0, umur });
    }
  };
  for (const j of (k.pupuk && k.pupuk.jadwal) || []) tambah('pupuk', 'Pemupukan', j.rincian || '', j.waktu || '');
  for (const j of jadwalPemeliharaan(k)) tambah('pemeliharaan', j.kegiatan, j.rincian, j.waktu);

  const um = k.umur_panen;
  if (um && Number.isFinite(Number(um.min))) {
    const lo = Number(um.min);
    const hi = Number.isFinite(Number(um.max)) ? Number(um.max) : lo;
    const sat = String(um.satuan || 'hari').toLowerCase();
    const basisSemai = /hss|semai/i.test(um.keterangan || '');
    let dasar = tanam;
    if (basisSemai && adaSemai) dasar = semai;
    else if (basisSemai) catatan.push('Umur panen komoditas ini dihitung sejak semai. Karena tanggal semai tidak diisi, perkiraan panen dihitung dari tanggal tanam sehingga bisa lebih lambat beberapa minggu (sebesar umur bibit saat dipindah). Isi tanggal semai agar lebih tepat.');
    let dari;
    let sampai;
    if (sat.startsWith('tahun')) { dari = tambahBulan(dasar, lo * 12); sampai = tambahBulan(dasar, hi * 12); }
    else if (sat.startsWith('bulan')) { dari = tambahBulan(dasar, lo); sampai = tambahBulan(dasar, hi); }
    else if (sat.startsWith('minggu')) { dari = tambahHari(dasar, lo * 7); sampai = tambahHari(dasar, hi * 7); }
    else { dari = tambahHari(dasar, lo); sampai = tambahHari(dasar, hi); }
    kegiatan.push({ jenis: 'panen', kegiatan: 'Perkiraan panen', rincian: (k.hasil && k.hasil.bentuk) ? `Hasil berupa ${k.hasil.bentuk}.` : '', dari, sampai, umur: `${fmtRentang([lo, hi])} ${um.satuan || 'hari'}${um.keterangan ? ` ${um.keterangan}` : ''}` });
  }

  // Kegiatan "sebelum tanam" tanpa tanggal diletakkan tepat sebelum baris tanam.
  for (const e of kegiatan) if (e.sebelum && !e.dari) e.sebelumTanggal = tanam;
  const nilai = (e) => (e.dari ? keUtc(e.dari) : e.sebelum ? keUtc(tanam) - 1 : 1e15);
  kegiatan.forEach((e, i) => { e._i = i; });
  kegiatan.sort((a, b) => nilai(a) - nilai(b) || (URUT_JENIS[a.jenis] ?? 9) - (URUT_JENIS[b.jenis] ?? 9) || a._i - b._i);
  kegiatan.forEach((e) => { delete e._i; });
  return { kegiatan, catatan };
}

function lipatIcs(baris) {
  const enc = new TextEncoder();
  if (enc.encode(baris).length <= 75) return baris;
  const out = [];
  let cur = '';
  let len = 0;
  for (const ch of baris) {
    const l = enc.encode(ch).length;
    const batas = out.length ? 74 : 75;
    if (len + l > batas) { out.push(cur); cur = ch; len = l; } else { cur += ch; len += l; }
  }
  out.push(cur);
  return out.join('\r\n ');
}

/** Berkas iCalendar (.ics) berisi acara sehari penuh untuk setiap kegiatan bertanggal. */
export function buatIcs(kegiatan, { judul = 'Jadwal tanam Serum78', dibuat = new Date(), domain = 'serum78.com' } = {}) {
  const esc = (t) => String(t || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const stamp = dibuat.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const baris = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Serum78//Kalkulator Jadwal Tanam//ID', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(judul)}`];
  (kegiatan || []).filter((e) => e.dari).forEach((e, i) => {
    baris.push('BEGIN:VEVENT', `UID:${stamp}-${i}@${domain}`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${e.dari.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${tambahHari(e.sampai || e.dari, 1).replace(/-/g, '')}`,
      `SUMMARY:${esc(`${e.kegiatan}${e.umur ? ` (${e.umur})` : ''}`)}`);
    if (e.rincian) baris.push(`DESCRIPTION:${esc(e.rincian)}`);
    baris.push('TRANSP:TRANSPARENT', 'END:VEVENT');
  });
  baris.push('END:VCALENDAR');
  return baris.map(lipatIcs).join('\r\n') + '\r\n';
}

// ------------------------------------------------------------------ air
/** Kc preset untuk satu fase; rentang tabel → nilai tengah. */
export function nilaiKc(preset, kunci) {
  if (!preset) return null;
  const v = preset[kunci];
  if (Array.isArray(v)) return Math.round((v[0] + v[1]) / 2 * 1000) / 1000;
  return Number.isFinite(v) ? v : null;
}

/** ETc = Kc × ETo; 1 mm di 1 m² = 1 L. Bruto = neto ÷ efisiensi. */
export function kebutuhanAir({ eto, kc, luasM2, efisiensiPersen = 100, luasPerTanamanM2 = null }) {
  const etc = eto * kc;
  const ef = efisiensiPersen / 100;
  const netHarianL = etc * luasM2;
  const brutoHarianL = netHarianL / ef;
  const pt = luasPerTanamanM2 > 0 ? { luasM2: luasPerTanamanM2, netL: etc * luasPerTanamanM2, brutoL: etc * luasPerTanamanM2 / ef } : null;
  return { etc, netHarianL, brutoHarianL, netMingguanL: netHarianL * 7, brutoMingguanL: brutoHarianL * 7, perTanaman: pt, efisiensi: efisiensiPersen };
}

// ------------------------------------------------------------------ pupuk
const HARA_UTAMA = ['N', 'P2O5', 'K2O'];
const lbl = (h) => LABEL_HARA[h] || h;
const kadar = (p, h) => (p && p.kandungan && p.kandungan[h] !== undefined ? tengah(p.kandungan[h]) || 0 : 0);

/**
 * Hara → pupuk. target = { N, P2O5, K2O } kg/ha.
 * strategi "tunggal": sumber = { N, P2O5, K2O } (objek pupuk). Urutan hitung P → K → N agar N dari sumber P/K diperhitungkan.
 * strategi "npk": npk (objek pupuk) dengan dosis otomatis (hara pembatas) atau npkDosis kg/ha, lalu ditambal pupuk tunggal.
 */
export function dosisDariHara({ target = {}, strategi = 'tunggal', sumber = {}, npk = null, npkDosis = null }) {
  const sisa = { N: Number(target.N) || 0, P2O5: Number(target.P2O5) || 0, K2O: Number(target.K2O) || 0 };
  const baris = [];
  const langkah = [];
  const tambahBaris = (pupuk, kgHa, peran) => {
    const ada = baris.find((b) => b.pupuk === pupuk);
    if (ada) ada.kgHa += kgHa; else baris.push({ pupuk, nama: pupuk.nama, kgHa, peran });
  };
  if (strategi === 'npk' && npk) {
    let dosis = Number(npkDosis) > 0 ? Number(npkDosis) : null;
    if (dosis) langkah.push(`${npk.nama}: dosis ditetapkan ${fmt(dosis)} kg/ha.`);
    else {
      const calon = HARA_UTAMA.filter((h) => kadar(npk, h) > 0 && sisa[h] > 0).map((h) => ({ h, kg: sisa[h] * 100 / kadar(npk, h) }));
      if (calon.length) {
        const min = calon.reduce((a, b) => (b.kg < a.kg ? b : a));
        dosis = min.kg;
        langkah.push(`${npk.nama}: hara pembatas ${lbl(min.h)} → ${fmt(sisa[min.h])} kg ÷ ${fmt(kadar(npk, min.h))}% = ${fmt(dosis)} kg/ha.`);
      } else langkah.push(`${npk.nama}: tidak ada target hara yang bisa dipenuhi pupuk ini.`);
    }
    if (dosis > 0) {
      tambahBaris(npk, dosis, 'NPK');
      for (const h of HARA_UTAMA) {
        const beri = dosis * kadar(npk, h) / 100;
        if (beri > 0) { sisa[h] -= beri; langkah.push(`  ${npk.nama} memberi ${lbl(h)} ${fmt(dosis)} × ${fmt(kadar(npk, h))}% = ${fmt(beri)} kg.`); }
      }
    }
  }
  for (const h of ['P2O5', 'K2O', 'N']) {
    const butuh = sisa[h];
    if (!(butuh > 1e-9)) continue;
    const p = sumber[h];
    const k = kadar(p, h);
    if (!p || !(k > 0)) { langkah.push(`${lbl(h)} masih kurang ${fmt(butuh)} kg/ha, tetapi sumber pupuknya belum dipilih.`); continue; }
    const kg = butuh * 100 / k;
    tambahBaris(p, kg, h);
    langkah.push(`${p.nama} = ${fmt(butuh)} kg ${lbl(h)} ÷ ${fmt(k)}% = ${fmt(kg)} kg/ha.`);
    for (const h2 of HARA_UTAMA) {
      const beri = kg * kadar(p, h2) / 100;
      sisa[h2] -= beri;
      if (h2 !== h && beri > 0) langkah.push(`  ${p.nama} juga memberi ${lbl(h2)} ${fmt(beri)} kg.`);
    }
  }
  const lebih = HARA_UTAMA.filter((h) => sisa[h] < -0.05).map((h) => ({ kode: h, label: lbl(h), kg: -sisa[h] }));
  const kurang = HARA_UTAMA.filter((h) => sisa[h] > 0.05).map((h) => ({ kode: h, label: lbl(h), kg: sisa[h] }));
  const th = totalHara(baris.map((b) => ({ ...b, kgHa: [b.kgHa, b.kgHa] })));
  return { baris, langkah, lebih, kurang, hara: th.hara.map((x) => ({ kode: x.kode, label: x.label, kgHa: x.kgHa[0] })) };
}

/** Pupuk → hara: baris [{ pupuk: {kandungan}, kg }] untuk luas tertentu → hara total, per ha, per m². */
export function haraDariDaftar(baris, luasM2) {
  const total = {};
  for (const r of baris || []) {
    if (!r || !r.pupuk || !r.pupuk.kandungan || !(r.kg > 0)) continue;
    const x = haraDariPupuk(r.pupuk.kandungan, r.kg);
    for (const [h, v] of Object.entries(x)) total[h] = (total[h] || 0) + v;
  }
  const luasHa = luasM2 / 10000;
  const urut = [...URUTAN_HARA, ...Object.keys(total).filter((h) => !URUTAN_HARA.includes(h)).sort()];
  return urut.filter((h) => total[h] > 0).map((h) => ({ kode: h, label: lbl(h), kg: total[h], kgHa: total[h] / luasHa, gM2: total[h] * 1000 / luasM2 }));
}

// ------------------------------------------------------------------ kapur
/** Kebutuhan kapur metode Al-dd; cce = nilai setara CaCO₃ bahan (%). */
export function kebutuhanKapur({ alDd, faktor = 1.5, kedalamanCm = 20, bd = 1, cce = 100, luasM2 = 10000 }) {
  const caco3THa = kebutuhanKapurAlDd({ alDd, faktor, kedalamanCm, bd, kemurnianPersen: 100 });
  const tHa = caco3THa * 100 / cce;
  return {
    meKapur: faktor * alDd, bobotTanahTHa: kedalamanCm * bd * 100, caco3THa, tHa,
    kgLuas: tHa * 1000 * luasM2 / 10000, gM2: tHa * 100, bertahap: tHa > 4
  };
}

// ------------------------------------------------------------------ kompos
/** Bahan [{ berat (kg segar), ka (%), c (% kering), n (% kering) }] → C/N campuran basis kering. */
export function komposCN(bahan) {
  let basah = 0;
  let kering = 0;
  let C = 0;
  let N = 0;
  const rinci = [];
  for (const b of bahan || []) {
    if (!(b && b.berat > 0)) continue;
    const kr = b.berat * (1 - b.ka / 100);
    const c = kr * b.c / 100;
    const n = kr * b.n / 100;
    basah += b.berat; kering += kr; C += c; N += n;
    rinci.push({ ...b, kering: kr, cKg: c, nKg: n, cn: b.n > 0 ? b.c / b.n : null });
  }
  const air = basah - kering;
  return { basah, kering, air, ka: basah > 0 ? air / basah * 100 : null, C, N, cn: N > 0 ? C / N : null, rinci };
}

/** Berapa kg (segar) bahan x perlu ditambahkan agar C/N campuran = target. null bila tidak mungkin. */
export function tambahanUntukCN(campuran, x, target) {
  const kr = 1 - x.ka / 100;
  const cx = kr * x.c / 100;
  const nx = kr * x.n / 100;
  const kg = (campuran.C - target * campuran.N) / (target * nx - cx);
  return Number.isFinite(kg) && kg > 0 ? kg : null;
}

/** Air (L) yang perlu ditambahkan agar kadar air campuran mencapai target (%). */
export function airUntukKA(campuran, targetPersen) {
  const t = targetPersen / 100;
  const w = (t * campuran.basah - campuran.air) / (1 - t);
  return w > 0 ? w : 0;
}

/** Saran penyesuaian C/N (menuju TARGET_CN) dan kadar air (menuju TARGET_KA) memakai bahan preset. */
export function saranKompos(c) {
  const out = { cn: [], air: null, status: 'kosong' };
  if (!c || c.cn === null) return out;
  const cari = (id) => BAHAN_KOMPOS.find((x) => x.id === id);
  const [lo, hi] = TARGET_CN;
  const isi = (ids, t1, t2) => {
    for (const id of ids) {
      const b = cari(id);
      if (!b) continue;
      const a = tambahanUntukCN(c, b, t1);
      const z = tambahanUntukCN(c, b, t2);
      if (a) out.cn.push({ id, nama: b.nama, kg: [a, z || a] });
    }
  };
  if (c.cn > hi) { out.status = 'tinggi'; isi(PENAMBAH_N, hi, lo); }
  else if (c.cn < lo) { out.status = 'rendah'; isi(PENAMBAH_C, lo, hi); }
  else out.status = 'ideal';
  if (c.ka < TARGET_KA[0]) out.air = { jenis: 'kering', liter: [airUntukKA(c, TARGET_KA[0]), airUntukKA(c, TARGET_KA[1])] };
  else if (c.ka > TARGET_KA[1]) out.air = { jenis: 'basah' };
  return out;
}

// ------------------------------------------------------------------ larutan semprot
/**
 * mode "konsentrasi": konsentrasi (ml atau g per L) → bahan per tangki & total.
 * mode "dosis": dosisHa (ml atau g per ha) ÷ volume semprot (L/ha) → konsentrasi.
 */
export function larutanSemprot({ mode = 'konsentrasi', konsentrasi = 0, dosisHa = 0, tangkiL, volumeHa, luasM2 }) {
  const luasHa = luasM2 / 10000;
  const k = mode === 'dosis' ? dosisHa / volumeHa : konsentrasi;
  const volumeTotal = volumeHa * luasHa;
  const jumlahTangki = volumeTotal / tangkiL;
  const penuh = Math.floor(jumlahTangki + 1e-9);
  return {
    konsentrasi: k, perTangki: k * tangkiL, dosisHa: k * volumeHa, volumeTotal, jumlahTangki,
    tangkiPenuh: penuh, sisaL: Math.max(0, volumeTotal - penuh * tangkiL), totalBahan: k * volumeTotal
  };
}

// ------------------------------------------------------------------ panen
/** Ubinan → produktivitas GKP & GKG (t/ha), beras, dan produksi untuk luas tertentu (kg). */
export function ubinan({ luasUbinanM2, bobotKg, kaPanen, kaAcuan = 14, rendemenPersen = 64.02, luasM2 = 10000 }) {
  const gkp = produktivitasUbinan(bobotKg, luasUbinanM2);
  if (gkp === null) return null;
  const gkg = koreksiKadarAir(gkp, kaPanen, kaAcuan);
  const beras = gkg * rendemenPersen / 100;
  const ha = luasM2 / 10000;
  return { luasUbinanM2, gkp, gkg, beras, produksi: { gkp: gkp * ha * 1000, gkg: gkg * ha * 1000, beras: beras * ha * 1000 } };
}

export function keringkan({ bobot, kaAwal, kaAkhir }) {
  const akhir = koreksiKadarAir(bobot, kaAwal, kaAkhir);
  const susut = bobot - akhir;
  return { akhir, susut, susutPersen: susut / bobot * 100, bahanKering: bobot * (100 - kaAwal) / 100 };
}

export function kadarAirDariBobot({ basah, kering }) {
  const air = basah - kering;
  return { air, kaBasah: air / basah * 100, kaKering: air / kering * 100 };
}

// ------------------------------------------------------------------ usaha tani
/** Baris biaya [{ kategori, uraian, jumlah, harga }] + produksi (kg) + harga (Rp/kg) + luas → analisis. */
export function usahaTani({ biaya = [], produksi = 0, harga = 0, luasM2 = 10000 }) {
  const rows = biaya.map((b) => ({ ...b, nilai: (Number(b.jumlah) || 0) * (Number(b.harga) || 0) }));
  const total = rows.reduce((s, r) => s + r.nilai, 0);
  const perKategori = {};
  for (const r of rows) perKategori[r.kategori] = (perKategori[r.kategori] || 0) + r.nilai;
  const penerimaan = produksi * harga;
  const pendapatan = penerimaan - total;
  const ha = luasM2 / 10000;
  return {
    rows, total, perKategori, penerimaan, pendapatan,
    rc: total > 0 ? penerimaan / total : null, bc: total > 0 ? pendapatan / total : null,
    bepHarga: produksi > 0 ? total / produksi : null, bepProduksi: harga > 0 ? total / harga : null,
    perHa: { biaya: total / ha, penerimaan: penerimaan / ha, pendapatan: pendapatan / ha, produksi: produksi / ha }
  };
}

// ------------------------------------------------------------------ kehutanan
/** Kebutuhan bibit pohon. lubangCm = { p, l, d } (opsional) untuk volume galian. */
export function bibitPohon({ pola, luasM2, sulamPersen = 0, cadanganPersen = 0, lubangCm = null }) {
  const perM2 = populasiPerM2(pola);
  if (!(perM2 > 0) || !(luasM2 > 0)) return null;
  const lubang = Math.round(perM2 * luasM2);
  const sulaman = Math.max(0, Math.ceil(lubang * sulamPersen / 100 - 1e-7));
  const cadangan = Math.max(0, Math.ceil((lubang + sulaman) * cadanganPersen / 100 - 1e-7));
  let galian = null;
  if (lubangCm && lubangCm.p > 0 && lubangCm.l > 0 && lubangCm.d > 0) {
    const v = lubangCm.p * lubangCm.l * lubangCm.d / 1e6;
    galian = { perLubangM3: v, totalM3: v * lubang };
  }
  return { perM2, perHa: perM2 * 10000, luasPerPohonM2: 1 / perM2, lubang, sulaman, cadangan, total: lubang + sulaman + cadangan, galian };
}

/** Smalian: rata-rata luas bontos pangkal & ujung × panjang (m³). */
export function volumeSmalian(dpCm, duCm, panjangM) {
  const ap = Math.PI / 4 * (dpCm / 100) ** 2;
  const au = Math.PI / 4 * (duCm / 100) ** 2;
  return (ap + au) / 2 * panjangM;
}

/** Huber: luas penampang tengah × panjang (m³). */
export function volumeHuber(dmCm, panjangM) {
  return Math.PI / 4 * (dmCm / 100) ** 2 * panjangM;
}

/**
 * Brereton metrik (P.14/VI-BIKPHH/2009): I = 0,7854 × d² × p ÷ 10.000; d = (dp + du) ÷ 2.
 * bulatkan: diameter dibulatkan ke bawah per cm, panjang ke bawah per 10 cm (tata usaha kayu).
 */
export function volumeBrereton(dpCm, duCm, panjangM, bulatkan = false) {
  if (bulatkan) {
    const dp = Math.floor(dpCm + 1e-9);
    const du = Math.floor(duCm + 1e-9);
    const d = Math.floor((dp + du) / 2 + 1e-9);
    const p = Math.floor(panjangM * 10 + 1e-9) / 10;
    return { d, p, dp, du, volume: volumeKayuBulat(d, p) };
  }
  const d = (dpCm + duCm) / 2;
  return { d, p: panjangM, dp: dpCm, du: duCm, volume: volumeKayuBulat(d, panjangM) };
}

// ------------------------------------------------------------------ intensitas serangan OPT
/** Kerusakan mutlak: I = n ÷ N × 100% (n unit terserang dari N unit diamati). null bila isian tidak sah. */
export function intensitasMutlak({ n, N }) {
  if (!(N > 0) || !(n >= 0) || n > N) return null;
  return { n, N, sehat: N - n, persen: n * 100 / N };
}

/**
 * Kerusakan tidak mutlak (berdasarkan skor): I = Σ(nᵢ × vᵢ) ÷ (Z × N) × 100%.
 * jumlah[v] = banyak unit dengan skor v (v = 0 … Z, jadi panjangnya Z + 1); Z = skor tertinggi; N = Σ nᵢ.
 * Juga mengembalikan unit bergejala (skor ≥ 1) sebagai pembanding kerusakan mutlak dari data yang sama.
 */
export function intensitasSkor({ jumlah, skorMaks }) {
  const Z = skorMaks;
  if (!Array.isArray(jumlah) || !(Z > 0) || jumlah.length !== Z + 1 || jumlah.some((x) => !(x >= 0))) return null;
  const N = jumlah.reduce((s, x) => s + x, 0);
  if (!(N > 0)) return null;
  const baris = jumlah.map((n, v) => ({ skor: v, n, nv: n * v, persenUnit: n * 100 / N }));
  const jumlahNilai = baris.reduce((s, b) => s + b.nv, 0);
  const bergejala = N - jumlah[0];
  return { Z, N, baris, jumlahNilai, persen: jumlahNilai * 100 / (Z * N), bergejala, persenBergejala: bergejala * 100 / N };
}

/**
 * Kategori serangan untuk intensitas (%) menurut daftar menaik { id, nama, maks } (batas atas inklusif; maks null =
 * tanpa batas). 0% → { id: 'nihil' } (tidak ada serangan); di luar 0–100 atau bukan angka → null.
 */
export function kategoriSerangan(persen, daftar = KATEGORI_SERANGAN) {
  if (!Number.isFinite(persen) || persen < 0 || persen > 100 + 1e-9) return null;
  if (persen === 0) return { id: 'nihil', nama: 'Tidak ada serangan', maks: 0, teks: '0%' };
  return daftar.find((k) => k.maks === null || k.maks === undefined || persen <= k.maks + 1e-9) || null;
}

/**
 * Banyak desimal untuk menampilkan intensitas (%): bawaan 2. Bila pembulatan membuat nilai tampak tepat 0% atau tepat
 * di batas kategori (25, 50, 85%) padahal tidak, desimal ditambah (paling banyak 9) agar angka tampilan tidak
 * bertentangan dengan kategorinya — mis. 25,004% (kategori Sedang) tidak tampil sebagai "25%".
 */
export function desimalPersen(persen, daftar = KATEGORI_SERANGAN, bawaan = 2) {
  if (!Number.isFinite(persen)) return bawaan;
  const batas = [0, ...daftar.map((k) => k.maks).filter(Number.isFinite)];
  for (let d = bawaan; d <= 9; d++) {
    // Bandingkan teks yang benar-benar tampil (fmt id-ID: koma desimal, titik ribuan), bukan pembulatan sendiri.
    const tampil = Number(fmt(persen, d).replace(/\./g, '').replace(',', '.'));
    if (!batas.some((b) => tampil === b && Math.abs(persen - b) > 1e-9)) return d;
  }
  return 9;
}

// ------------------------------------------------------------------ CSV
export function keCsv(baris, pemisah = ',') {
  const sel = (v) => {
    if (v === null || v === undefined) return '';
    let s = typeof v === 'number' ? (pemisah === ';' ? String(v).replace('.', ',') : String(v)) : String(v);
    if (/["\r\n]/.test(s) || s.includes(pemisah)) s = `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  return '\uFEFF' + baris.map((r) => r.map(sel).join(pemisah)).join('\r\n') + '\r\n';
}
