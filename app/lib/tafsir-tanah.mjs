// Tafsir otomatis hasil uji tanah memakai src/data/kriteria/kriteria-tanah.json (disalin build ke
// public/data/kriteria-tanah.json). Aturan baca sama dengan kelasParameter() di src/assets/js/kesuburan.js
// (kalkulator & status kesuburan PPT): kelas berurutan menaik; nilai masuk kelas i bila lebih kecil dari min kelas i+1
// (bila kelas berikutnya tidak menulis min: nilai ≤ max kelas i); kelas terakhir menampung sisanya.
import { PARAM_UJI } from './db.mjs';

const angkaAtauNull = (x) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));

/**
 * Kelas untuk satu nilai. Mengembalikan { indeks, label, teks } atau null (nilai kosong, atau di bawah min kelas terendah).
 * Nilai di celah antarbatas (mis. C-organik 0,9995 di antara max 0,999 dan min 1,0) masuk kelas bawah — sama dengan
 * status kesuburan PPT yang tampil di halaman yang sama, jadi kelas parameter dan statusnya tidak saling bertentangan.
 */
export function kelasNilai(param, nilai) {
  if (!param || !Array.isArray(param.kelas) || !param.kelas.length) return null;
  const v = Number(nilai);
  if (nilai === null || nilai === undefined || nilai === '' || !Number.isFinite(v)) return null;
  const kelas = param.kelas;
  const hasil = (i) => ({ indeks: i, label: kelas[i].label, teks: kelas[i].teks });
  const min0 = angkaAtauNull(kelas[0] && kelas[0].min);
  if (min0 !== null && v < min0) return null;
  for (let i = 0; i < kelas.length - 1; i++) {
    const minBerikut = angkaAtauNull(kelas[i + 1] && kelas[i + 1].min);
    if (minBerikut !== null) {
      if (v < minBerikut) return hasil(i);
      continue;
    }
    const max = angkaAtauNull(kelas[i] && kelas[i].max);
    if (max !== null && v <= max) return hasil(i);
  }
  return hasil(kelas.length - 1);
}

// Lencana per parameter menurut indeks kelas (5 kelas: SR, R, S, T, ST; pH 6 kelas).
const WARNA = {
  _hara: ['badge-red', 'badge-gold', 'badge-green', 'badge-green', 'badge-blue'],
  ph_h2o: ['badge-red', 'badge-gold', 'badge-green', 'badge-green', 'badge-gold', 'badge-red'],
  cn: ['badge-gold', 'badge-green', 'badge-green', 'badge-gold', 'badge-red'],
  kej_al: ['badge-green', 'badge-green', 'badge-gold', 'badge-red', 'badge-red'],
  dhl: ['badge-green', 'badge-green', 'badge-gold', 'badge-red', 'badge-red'],
  na_dd: ['badge-green', 'badge-green', 'badge-gold', 'badge-red', 'badge-red']
};

export function warnaKelas(id, indeks) {
  const daftar = WARNA[id] || WARNA._hara;
  return daftar[Math.min(indeks, daftar.length - 1)] || 'badge';
}

// ------------------------------------------------------------------ tekstur (segitiga USDA)

/** Kelas tekstur USDA (nama Indonesia) dari persen pasir, debu, liat. Null bila data tidak lengkap. */
export function kelasTekstur(pasir, debu, liat) {
  const S = Number(pasir);
  const Si = Number(debu);
  const C = Number(liat);
  if (![S, Si, C].every((x) => Number.isFinite(x) && x >= 0 && x <= 100)) return null;
  const jumlah = S + Si + C;
  if (Math.abs(jumlah - 100) > 2) return null;
  // Normalisasi ke 100 agar pembulatan lab tidak menggeser kelas.
  const s = (S * 100) / jumlah;
  const si = (Si * 100) / jumlah;
  const c = (C * 100) / jumlah;
  if (si + 1.5 * c < 15) return 'pasir';
  if (si + 1.5 * c >= 15 && si + 2 * c < 30) return 'pasir berlempung';
  if ((c >= 7 && c < 20 && s > 52 && si + 2 * c >= 30) || (c < 7 && si < 50 && si + 2 * c >= 30)) return 'lempung berpasir';
  if (c >= 7 && c < 27 && si >= 28 && si < 50 && s <= 52) return 'lempung';
  if ((si >= 50 && c >= 12 && c < 27) || (si >= 50 && si < 80 && c < 12)) return 'lempung berdebu';
  if (si >= 80 && c < 12) return 'debu';
  if (c >= 20 && c < 35 && si < 28 && s > 45) return 'lempung liat berpasir';
  if (c >= 27 && c < 40 && s > 20 && s <= 45) return 'lempung berliat';
  if (c >= 27 && c < 40 && s <= 20) return 'lempung liat berdebu';
  if (c >= 35 && s > 45) return 'liat berpasir';
  if (c >= 40 && si >= 40) return 'liat berdebu';
  if (c >= 40 && s <= 45 && si < 40) return 'liat';
  return null;
}

// ------------------------------------------------------------------ saran

const TAUTAN = {
  kapur: { url: '/tanah/ph-tanah-dan-pengapuran/', teks: 'pH tanah & pengapuran' },
  kapurKalk: { url: '/kalkulator/kebutuhan-kapur/', teks: 'Kalkulator kebutuhan kapur' },
  kimia: { url: '/tanah/sifat-kimia-tanah/', teks: 'Sifat kimia tanah' },
  bo: { url: '/tanah/bahan-organik-tanah/', teks: 'Bahan organik tanah' },
  kompos: { url: '/pupuk/kompos/', teks: 'Kompos' },
  kandang: { url: '/pupuk/pupuk-kandang/', teks: 'Pupuk kandang' },
  n: { url: '/hara/nitrogen/', teks: 'Nitrogen' },
  p: { url: '/hara/fosfor/', teks: 'Fosfor' },
  k: { url: '/hara/kalium/', teks: 'Kalium' },
  ca: { url: '/hara/kalsium/', teks: 'Kalsium' },
  mg: { url: '/hara/magnesium/', teks: 'Magnesium' },
  subur: { url: '/tanah/kesuburan-tanah/', teks: 'Kesuburan tanah' },
  racun: { url: '/hara/keracunan-hara/', teks: 'Keracunan hara' },
  salin: { url: '/tanah/lahan-salin-dan-pasir-pantai/', teks: 'Lahan salin' },
  dosis: { url: '/pupuk/cara-menghitung-dosis-pupuk/', teks: 'Cara menghitung dosis pupuk' },
  fisik: { url: '/tanah/sifat-fisik-tanah/', teks: 'Sifat fisik tanah' }
};

const RENDAH = (ix) => ix !== null && ix <= 1; // sangat rendah / rendah
const TINGGI = (ix) => ix !== null && ix >= 3; // tinggi / sangat tinggi

/**
 * Tafsir lengkap satu baris uji tanah.
 * Kembalikan { baris: [{ id, label, satuan, nilai, kelas, warna, dihitung }], saran: [{ teks, tautan: [] }], tekstur }
 */
export function tafsirUji(uji, kriteria) {
  const params = kriteria && Array.isArray(kriteria.parameter) ? kriteria.parameter : [];
  const peta = Object.fromEntries(params.map((p) => [p.id, p]));
  const baris = [];
  const kelasIx = {};
  for (const id of PARAM_UJI) {
    let nilai = uji[id];
    let dihitung = false;
    if ((nilai === null || nilai === undefined) && id === 'cn' && Number(uji.c_organik) > 0 && Number(uji.n_total) > 0) {
      nilai = Math.round((uji.c_organik / uji.n_total) * 10) / 10;
      dihitung = true;
    }
    if (nilai === null || nilai === undefined) continue;
    const p = peta[id];
    const k = p ? kelasNilai(p, nilai) : null;
    kelasIx[id] = k ? k.indeks : null;
    baris.push({
      id, label: p ? p.label : id, satuan: p ? p.satuan || '' : '', metode: p ? p.metode || '' : '', nilai,
      kelas: k ? k.label : null, rentang: k ? k.teks : null, warna: k ? warnaKelas(id, k.indeks) : 'badge', dihitung
    });
  }

  const saran = [];
  const ph = uji.ph_h2o;
  if (Number.isFinite(ph) && ph < 5.5) {
    saran.push({ teks: `Tanah masam (pH ${String(ph).replace('.', ',')}). Pertimbangkan pengapuran dengan dolomit atau kaptan; takarannya dihitung dari Al-dd atau kejenuhan Al, bukan dari pH saja.`, tautan: [TAUTAN.kapur, TAUTAN.kapurKalk] });
  } else if (Number.isFinite(ph) && ph > 7.5) {
    saran.push({ teks: 'Tanah alkalis: ketersediaan P, Fe, Mn, dan Zn menurun. Utamakan bahan organik dan pupuk bereaksi masam (mis. ZA); hindari pengapuran.', tautan: [TAUTAN.kimia, TAUTAN.bo] });
  }
  if (RENDAH(kelasIx.c_organik ?? null)) {
    saran.push({ teks: 'C-organik rendah: tambahkan bahan organik (kompos, pupuk kandang, jerami/sisa tanaman dikembalikan) untuk memperbaiki struktur, daya simpan air, dan KTK.', tautan: [TAUTAN.bo, TAUTAN.kompos, TAUTAN.kandang] });
  }
  if (RENDAH(kelasIx.n_total ?? null)) {
    saran.push({ teks: 'N-total rendah: tanaman membutuhkan pupuk N (urea/ZA/NPK) dengan takaran penuh anjuran dan diberikan bertahap.', tautan: [TAUTAN.n, TAUTAN.dosis] });
  }
  if (TINGGI(kelasIx.cn ?? null)) {
    saran.push({ teks: 'Rasio C/N tinggi: bahan organik belum terurai sempurna dan dapat mengikat N sementara. Gunakan kompos yang sudah matang.', tautan: [TAUTAN.kompos] });
  }
  const pRendah = ['p2o5_hcl', 'p2o5_bray', 'p2o5_olsen'].some((id) => RENDAH(kelasIx[id] ?? null));
  const pTinggi = ['p2o5_hcl', 'p2o5_bray', 'p2o5_olsen'].some((id) => TINGGI(kelasIx[id] ?? null));
  if (pRendah) {
    saran.push({ teks: 'Fosfor rendah: berikan pupuk P (SP-36/TSP/NPK) sesuai rekomendasi; pada tanah masam, pengapuran dan bahan organik membantu P lebih tersedia.', tautan: [TAUTAN.p] });
  } else if (pTinggi) {
    saran.push({ teks: 'Fosfor tinggi: takaran pupuk P dapat dikurangi (umumnya cukup takaran pemeliharaan).', tautan: [TAUTAN.p] });
  }
  const kRendah = ['k2o_hcl', 'k_dd'].some((id) => RENDAH(kelasIx[id] ?? null));
  const kTinggi = ['k2o_hcl', 'k_dd'].some((id) => TINGGI(kelasIx[id] ?? null));
  if (kRendah) {
    saran.push({ teks: 'Kalium rendah: berikan pupuk K (KCl/ZK/NPK); mengembalikan jerami ke lahan juga menambah K.', tautan: [TAUTAN.k] });
  } else if (kTinggi) {
    saran.push({ teks: 'Kalium tinggi: takaran pupuk K dapat dikurangi.', tautan: [TAUTAN.k] });
  }
  if (RENDAH(kelasIx.ktk ?? null)) {
    saran.push({ teks: 'KTK rendah: tanah kurang mampu menahan hara sehingga pupuk mudah tercuci. Berikan pupuk bertahap dan tambahkan bahan organik.', tautan: [TAUTAN.subur, TAUTAN.bo] });
  }
  if (RENDAH(kelasIx.ca_dd ?? null)) saran.push({ teks: 'Ca dapat ditukar rendah: kapur pertanian (kaptan) atau dolomit juga menyumbang Ca.', tautan: [TAUTAN.ca, TAUTAN.kapur] });
  if (RENDAH(kelasIx.mg_dd ?? null)) saran.push({ teks: 'Mg dapat ditukar rendah: dolomit atau kieserit dapat menambah Mg.', tautan: [TAUTAN.mg] });
  if (RENDAH(kelasIx.kb ?? null)) saran.push({ teks: 'Kejenuhan basa rendah: kompleks jerapan didominasi H dan Al; pengapuran dan bahan organik membantu.', tautan: [TAUTAN.kapur] });
  if ((kelasIx.kej_al ?? -1) >= 3) {
    saran.push({ teks: 'Kejenuhan Al tinggi: berisiko keracunan aluminium pada tanaman peka. Pengapuran dianjurkan.', tautan: [TAUTAN.kapur, TAUTAN.racun] });
  }
  if ((kelasIx.dhl ?? -1) >= 3 || (kelasIx.na_dd ?? -1) >= 3) {
    saran.push({ teks: 'Salinitas/natrium tinggi: perbaiki drainase dan pencucian garam, pilih varietas toleran salin, dan tambahkan bahan organik atau gipsum.', tautan: [TAUTAN.salin] });
  }

  const teksturDihitung = kelasTekstur(uji.pasir, uji.debu, uji.liat);
  const tekstur = uji.tekstur || teksturDihitung || null;
  if (tekstur && /pasir/.test(tekstur) && !/liat/.test(tekstur)) {
    saran.push({ teks: 'Tekstur berpasir: daya simpan air dan hara rendah. Berikan air dan pupuk lebih sering dalam takaran kecil; tambahkan bahan organik.', tautan: [TAUTAN.fisik] });
  } else if (tekstur && /^liat/.test(tekstur)) {
    saran.push({ teks: 'Tekstur liat: drainase cenderung lambat; olah tanah pada kelembapan yang tepat dan buat saluran drainase.', tautan: [TAUTAN.fisik] });
  }
  return { baris, saran, tekstur: { tercatat: uji.tekstur || null, dihitung: teksturDihitung } };
}

/** Ringkasan satu kalimat untuk daftar uji tanah (mis. "pH 5,2 Masam · C-org Rendah"). */
export function ringkasTafsir(uji, kriteria) {
  const t = tafsirUji(uji, kriteria);
  const pilih = ['ph_h2o', 'c_organik', 'n_total', 'p2o5_hcl', 'p2o5_bray', 'k2o_hcl', 'k_dd'];
  return t.baris.filter((b) => pilih.includes(b.id) && b.kelas).slice(0, 4);
}
