// Perhitungan ringkasan musim tanam (analisis usaha tani) dan rencana kebutuhan input.
// Semua fungsi murni (tanpa basis data) agar mudah diuji.
import { dosisKeKgHa, koreksiKadarAir, produktivitasUbinan, rentang, haraDariPupuk, URUTAN_HARA } from '../../src/assets/js/agro.js';
import { polaDefault, cariPola, populasiPola } from './data-situs.mjs';

const jumlahkan = (arr, f) => arr.reduce((s, x) => s + (Number(f(x)) || 0), 0);

/** Produktivitas t/ha dari kg dan m² (kg ÷ m² × 10). */
export function tHa(kg, m2) {
  if (!(m2 > 0) || !Number.isFinite(kg)) return null;
  return (kg / m2) * 10;
}

/**
 * Luas panen efektif: jumlah luas panen semua catatan, tetapi tidak lebih dari luas tanam
 * (tanaman yang dipanen berkali-kali di petak yang sama, mis. cabai, tidak dihitung berulang).
 */
export function luasPanenEfektif(musim, panen) {
  const total = jumlahkan(panen, (p) => p.luas_panen_m2);
  if (!(total > 0)) return null;
  const batas = Number(musim.luas_tanam_m2);
  return batas > 0 ? Math.min(total, batas) : total;
}

/**
 * Analisis usaha tani satu musim.
 * Biaya (TC) = Σ biaya kegiatan; Produksi = Σ hasil panen (kg);
 * Penerimaan (TR) = Σ hasil × harga (catatan berharga); Keuntungan = TR − TC; R/C = TR ÷ TC;
 * BEP harga = TC ÷ produksi; BEP produksi = TC ÷ harga rata-rata tertimbang.
 */
export function ringkasMusim(musim, { kegiatan = [], panen = [] } = {}) {
  const totalBiaya = jumlahkan(kegiatan, (k) => k.biaya_rp);
  const adaHok = kegiatan.some((k) => k.tenaga_kerja_hok !== null && k.tenaga_kerja_hok !== undefined);
  const totalHok = adaHok ? jumlahkan(kegiatan, (k) => k.tenaga_kerja_hok) : null;
  const biayaPerJenis = {};
  for (const k of kegiatan) biayaPerJenis[k.jenis] = (biayaPerJenis[k.jenis] || 0) + (Number(k.biaya_rp) || 0);

  const adaPanen = panen.length > 0;
  const produksiKg = adaPanen ? jumlahkan(panen, (p) => p.hasil_kg) : null;
  const luasPanen = adaPanen ? luasPanenEfektif(musim, panen) : null;
  const produktivitas = adaPanen ? tHa(produksiKg, luasPanen) : null;

  // Setara GKG 14%: hanya bila ada catatan GKP dengan kadar air (GKG dipakai apa adanya / dikoreksi ke 14%).
  let gkg = null;
  const gkp = panen.filter((p) => p.bentuk_hasil === 'GKP');
  if (gkp.some((p) => Number.isFinite(p.kadar_air_persen))) {
    let kg = 0;
    let lengkap = true;
    for (const p of panen) {
      if (p.bentuk_hasil === 'GKP') {
        if (Number.isFinite(p.kadar_air_persen) && p.kadar_air_persen < 100) kg += koreksiKadarAir(p.hasil_kg, p.kadar_air_persen, 14);
        else lengkap = false;
      } else if (p.bentuk_hasil === 'GKG') {
        kg += Number.isFinite(p.kadar_air_persen) && p.kadar_air_persen < 100 ? koreksiKadarAir(p.hasil_kg, p.kadar_air_persen, 14) : p.hasil_kg;
      } else {
        lengkap = false;
      }
    }
    gkg = { kg, tHa: tHa(kg, luasPanen), lengkap };
  }

  // Ubinan: rata-rata produktivitas ubinan semua catatan yang mengisi luas & bobot ubinan.
  const ubin = panen.filter((p) => p.ubinan_luas_m2 > 0 && Number.isFinite(p.ubinan_kg));
  let ubinan = null;
  if (ubin.length) {
    const nilai = ubin.map((p) => produktivitasUbinan(p.ubinan_kg, p.ubinan_luas_m2));
    const rata = nilai.reduce((s, x) => s + x, 0) / nilai.length;
    const gkgNilai = ubin.filter((p) => p.bentuk_hasil === 'GKP' && Number.isFinite(p.kadar_air_persen))
      .map((p) => produktivitasUbinan(koreksiKadarAir(p.ubinan_kg, p.kadar_air_persen, 14), p.ubinan_luas_m2));
    ubinan = { n: ubin.length, tHa: rata, gkgTHa: gkgNilai.length ? gkgNilai.reduce((s, x) => s + x, 0) / gkgNilai.length : null };
  }

  // Penerimaan dari catatan yang berharga.
  const berharga = panen.filter((p) => Number.isFinite(p.harga_per_kg));
  const penerimaan = berharga.length ? jumlahkan(berharga, (p) => p.hasil_kg * p.harga_per_kg) : null;
  const kgBerharga = jumlahkan(berharga, (p) => p.hasil_kg);
  const hargaRata = berharga.length && kgBerharga > 0 ? penerimaan / kgBerharga : null;
  const terjualKg = panen.some((p) => Number.isFinite(p.terjual_kg)) ? jumlahkan(panen, (p) => p.terjual_kg) : null;
  const nilaiTerjual = panen.some((p) => Number.isFinite(p.terjual_kg) && Number.isFinite(p.harga_per_kg))
    ? jumlahkan(panen.filter((p) => Number.isFinite(p.harga_per_kg)), (p) => (Number(p.terjual_kg) || 0) * p.harga_per_kg) : null;

  const keuntungan = penerimaan !== null ? penerimaan - totalBiaya : null;
  const rc = penerimaan !== null && totalBiaya > 0 ? penerimaan / totalBiaya : null;
  const bepHarga = produksiKg > 0 && totalBiaya > 0 ? totalBiaya / produksiKg : null;
  const bepProduksi = hargaRata > 0 && totalBiaya > 0 ? totalBiaya / hargaRata : null;
  const luasTanam = Number(musim.luas_tanam_m2) || null;
  return {
    totalBiaya, totalHok, biayaPerJenis,
    biayaPerHa: luasTanam ? (totalBiaya / luasTanam) * 10000 : null,
    hokPerHa: luasTanam && totalHok !== null ? (totalHok / luasTanam) * 10000 : null,
    produksiKg, luasPanenM2: luasPanen, produktivitasTHa: produktivitas, gkg, ubinan,
    penerimaan, hargaRata, terjualKg, nilaiTerjual, keuntungan, rc, bepHarga, bepProduksi,
    biayaPerKg: bepHarga,
    catatanTanpaHarga: panen.length - berharga.length,
    jumlahPanen: panen.length
  };
}

/** Coba baca jarak tanam bebas ("25 x 25 cm", "3×3 m", "30*30") menjadi pola persegi. */
export function polaDariJarak(teks) {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(?:x|×|\*)\s*(\d+(?:[.,]\d+)?)\s*(cm|m)?\s*$/i.exec(String(teks || ''));
  if (!m) return null;
  const a = Number(m[1].replace(',', '.'));
  const b = Number(m[2].replace(',', '.'));
  if (!(a > 0 && b > 0)) return null;
  // Tanpa satuan dianggap cm; jarak dalam meter harus ditulis dengan "m" (mis. "3 x 3 m").
  const meter = (m[3] || '').toLowerCase() === 'm';
  const pola = meter ? { tipe: 'persegi', jarak_m: [a, b] } : { tipe: 'persegi', jarak_cm: [a, b] };
  pola.nama = `${m[1]} × ${m[2]} ${meter ? 'm' : 'cm'}`;
  pola.id = 'jarak-bebas';
  return pola;
}

/**
 * Rencana kebutuhan input untuk luas tanam musim berdasarkan data komoditas.
 * Kembalikan null bila komoditas tidak dikenal.
 */
export function rencanaKebutuhan(musim, k, pupukPeta = {}) {
  if (!k) return null;
  const luas = Number(musim.luas_tanam_m2);
  if (!(luas > 0)) return null;
  let pola = cariPola(k, musim.pola_tanam);
  let sumberPola = 'dipilih';
  if (!pola && musim.jarak_tanam) {
    const p = polaDariJarak(musim.jarak_tanam);
    if (p) { pola = p; sumberPola = 'jarak'; }
  }
  if (!pola) { pola = polaDefault(k); sumberPola = 'acuan'; }
  const popM2 = populasiPola(pola);
  const popHa = popM2 ? popM2 * 10000 : null;
  const bahan = (k.benih && k.benih.bahan_tanam) || 'bibit';
  const satuanTitik = (pola && pola.satuan_tanam) || (k.tipe_tanaman === 'tahunan' ? 'pohon' : 'tanaman');
  const titik = popM2 ? popM2 * luas : null;
  const isi = rentang(pola && pola.isi_per_lubang);
  const sulam = Number((k.benih && k.benih.sulam_persen) || 0);
  const bibit = titik && isi ? [titik * isi[0], titik * isi[1]] : null;
  const bibitSulam = titik && sulam > 0 ? (isi ? [titik * isi[0] * (1 + sulam / 100), titik * isi[1] * (1 + sulam / 100)] : [titik * (1 + sulam / 100), titik * (1 + sulam / 100)]) : null;
  const kb = rentang(k.benih && k.benih.kebutuhan_kg_ha);
  const benihKg = kb ? [(kb[0] * luas) / 10000, (kb[1] * luas) / 10000] : null;

  const ubahPupuk = (e) => {
    const kgHa = dosisKeKgHa(e, popHa);
    const p = e.pupuk ? pupukPeta[e.pupuk] : null;
    return {
      slug: e.pupuk || null,
      nama: e.nama || (p && p.nama) || e.pupuk || 'Pupuk',
      halaman: p && p.halaman ? p.halaman : null,
      dosis: e.dosis, satuan: e.satuan, waktu: e.waktu || e.syarat || '',
      kgHa,
      kg: kgHa ? [(kgHa[0] * luas) / 10000, (kgHa[1] * luas) / 10000] : null,
      kandungan: p ? p.kandungan : null
    };
  };
  const pp = k.pupuk || {};
  const anorganik = (pp.anorganik || []).map(ubahPupuk);
  const organik = (pp.organik || []).map(ubahPupuk);
  const kapur = pp.kapur ? ubahPupuk(pp.kapur) : null;
  // Total hara anjuran (kg) untuk luas tanam.
  const lo = {};
  const hi = {};
  for (const a of anorganik) {
    if (!a.kg || !a.kandungan) continue;
    const x = haraDariPupuk(a.kandungan, a.kg[0]);
    const y = haraDariPupuk(a.kandungan, a.kg[1]);
    for (const h of Object.keys(x)) { lo[h] = (lo[h] || 0) + x[h]; hi[h] = (hi[h] || 0) + y[h]; }
  }
  const hara = URUTAN_HARA.filter((h) => lo[h] > 0).map((h) => ({ hara: h, kg: [lo[h], hi[h]] }));
  const potensi = rentang(k.hasil && k.hasil.potensi);
  const hasilKg = potensi && String(k.hasil.satuan || 't/ha').toLowerCase() === 't/ha' ? [(potensi[0] * luas) / 10, (potensi[1] * luas) / 10] : null;
  return {
    luas, pola, sumberPola, popM2, popHa, satuanTitik, titik, bahan, isi, bibit, sulam, bibitSulam, benihKg,
    satuanBenih: (k.benih && k.benih.satuan_benih) || 'benih',
    anorganik, organik, kapur, hara,
    alternatif: (pp.alternatif || []).map((alt) => ({ nama: alt.nama, anorganik: (alt.anorganik || []).map(ubahPupuk) })),
    sumberPupuk: pp.sumber || '',
    potensi, hasilSatuan: k.hasil ? k.hasil.satuan : null, hasilBentuk: k.hasil ? k.hasil.bentuk : null, hasilKg,
    umurPanen: k.umur_panen || null
  };
}

/** Perkiraan tanggal panen dari tanggal tanam/semai + umur panen komoditas. */
export function perkiraanPanen(musim, k) {
  const um = k && k.umur_panen;
  if (!um || !Number.isFinite(Number(um.min))) return null;
  const ket = String(um.keterangan || '').toLowerCase();
  const dariSemai = /semai|hss/.test(ket);
  const dasar = dariSemai ? (musim.tanggal_semai || null) : (musim.tanggal_tanam || null);
  if (!dasar) return null;
  const satuan = String(um.satuan || 'hari').toLowerCase();
  const faktor = satuan.startsWith('hari') ? 1 : satuan.startsWith('minggu') ? 7 : satuan.startsWith('bulan') ? 30.44 : null;
  if (!faktor) return null;
  const t = Date.parse(dasar + 'T00:00:00Z');
  if (!Number.isFinite(t)) return null;
  const tambah = (n) => new Date(t + Math.round(n * faktor) * 86400000).toISOString().slice(0, 10);
  return { dari: tambah(Number(um.min)), sampai: tambah(Number(um.max ?? um.min)), dasar: dariSemai ? 'semai' : 'tanam' };
}

/**
 * Hara yang sudah diberikan dari catatan pemupukan (bahan dicocokkan dengan nama/slug pupuk,
 * jumlah dalam kg/g/ton/kuintal). Kembalikan { hara: [{hara, kg, kgHa}], tidakDikenali: [] }.
 */
export function haraRealisasi(musim, kegiatan, pupukDaftar) {
  const cari = (teks) => {
    const t = String(teks || '').trim().toLowerCase();
    if (!t) return null;
    return pupukDaftar.find((p) => p.slug === t || String(p.nama).toLowerCase() === t || (p.nama_lain || []).some((n) => String(n).toLowerCase() === t)) || null;
  };
  const FAKTOR = { kg: 1, g: 0.001, gram: 0.001, ton: 1000, t: 1000, kuintal: 100, kw: 100 };
  const total = {};
  const tidakDikenali = [];
  for (const k of kegiatan) {
    if (k.jenis !== 'pemupukan' || !k.bahan) continue;
    const p = cari(k.bahan);
    const kodeSatuan = String(k.satuan || 'kg').trim().toLowerCase();
    const f = Object.hasOwn(FAKTOR, kodeSatuan) ? FAKTOR[kodeSatuan] : null; // satuan ketikan pengguna
    if (!p || !p.kandungan || !f || !Number.isFinite(k.jumlah)) { tidakDikenali.push(k.bahan); continue; }
    const h = haraDariPupuk(p.kandungan, k.jumlah * f);
    for (const [kunci, v] of Object.entries(h)) total[kunci] = (total[kunci] || 0) + v;
  }
  const luas = Number(musim.luas_tanam_m2);
  const hara = URUTAN_HARA.filter((h) => total[h] > 0).map((h) => ({ hara: h, kg: total[h], kgHa: luas > 0 ? (total[h] / luas) * 10000 : null }));
  return { hara, tidakDikenali: [...new Set(tidakDikenali)] };
}
