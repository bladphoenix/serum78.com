// preset.js — nilai bawaan dan preset bersumber untuk kalkulator Serum78.
// Data murni (tanpa DOM); dipakai modul kalkulator dan uji node --test.
// Setiap preset menyebut kunci sumbernya (lihat SUMBER) — sumber yang sama
// dicantumkan di halaman src/content/kalkulator/<id>.html.

export const SUMBER = {
  fao56: 'FAO Irrigation and Drainage Paper 56 (Allen dkk., 1998), Tabel 12 — Kc tunggal rata-rata waktu untuk iklim standar (RHmin ±45%, angin 2 m/detik)',
  faoEto: 'FAO Irrigation Water Management Training Manual No. 3 (1986), Tabel 5 — nilai indikatif ETo',
  etoBantul: 'Sholihah, Pulungan & Rizqi (2023), Proceedings ICoSIA 2022 — ETo Nawungan, Imogiri (Bantul) 4,28–5,73 mm/hari',
  faoEa: 'FAO Irrigation Water Management Training Manual No. 4 (1989), Annex I Tabel 8 — efisiensi aplikasi lapangan',
  udel: 'University of Delaware Cooperative Extension — Liming Materials and Management (nilai setara CaCO₃ bahan murni)',
  kamprath: 'Kamprath (1970) Soil Sci. Soc. Am. Proc. 34: 252–254 — kapur setara 1,5 × Al-dd; menurut Mendez & Kamprath (1978) takaran ini menetralkan sebagian besar Al yang meracuni (metode 16A1, definisi metode kimia tanah ANZSoilData)',
  cornellCn: 'Richard & Trautmann (1996), Cornell Composting — C/N Ratio (rumput N 2,4% C 45%; daun N 0,75% C 50%)',
  cornellKa: 'Richard & Trautmann (1996), Cornell Composting — Moisture Content (contoh hitungan: rumput 77%, daun 35%)',
  cornellTab6: 'Cornell Waste Management Institute — Compostable Raw Materials, Tabel 6',
  cornellAppB: 'Regan (1990), Cornell Composting — Data on Material Composition, Appendix B',
  dobermann: 'Dobermann & Fairhurst (2002), Rice straw management, Better Crops International 16 (Special Supplement), Tabel 1 — N jerami 0,5–0,8% bahan kering',
  isroi: 'Isroi (2008), dikutip Natalina, Sulastri & Aisah (2017) Jurnal Rekayasa, Teknologi, dan Sains 1(2), Tabel 2 — C/N kotoran ternak 10–20, jerami padi 50–70, serbuk gergaji 500, sisa sayuran 11–27',
  wu: 'Wu dkk. (2015) BioResources 10(1): 227–239 — sekam padi KA 9,5%, C 48,1%, N 0,78%',
  lu: 'Lu dkk. (2021) Molecules 26(15): 4441 — kotoran kambing KA 62,42%, TOC 276 g/kg, TN 18,6 g/kg',
  keng: 'Keng dkk. (2023) Bioengineering 10(8): 938 — ampas tahu KA 89%, TOC 56%, TKN 4,1%',
  humanure: 'Jenkins, The Humanure Handbook, Tabel 3.2 (dari Rynk 1992 & Gotaas 1956) — C/N kotoran ayam petelur 6–15',
  nebguide: 'Wortmann & Shapiro (2012), NebGuide G1315 — sisa sayuran KA 30–85%, N 2,5–4%, C/N 11–13; kotoran ayam C/N 4–18; syarat pengomposan C/N 25–30, kadar air 50–60%',
  faoKompos: 'Misra, Roy & Hiraoka (2003), FAO On-farm composting methods — C/N bahan 25–30 (20–40 masih dapat), kadar air 40–65%',
  bpsKonversi: 'BPS, Survei Konversi Gabah ke Beras (SKGB) 2018 — konversi GKG ke beras 64,02%, GKP ke GKG 83,38% (nasional)',
  hpp: 'Badan Pangan Nasional — HPP GKP di petani Rp6.500/kg sejak 15 Januari 2025 (Kepbadan No. 2/2025); Kepbadan No. 14/2025 (24 Januari 2025) memberlakukannya untuk semua kualitas tanpa rafaksi, dan HPP ini tetap dipakai pada 2026',
  bpsKa: 'BPS, Survei Konversi Gabah ke Beras (SKGB) 2018 — kadar air GKP umumnya sekitar 25% dan GKG sekitar 14% (mengacu Inpres No. 5/2015)',
  het: 'Kepmentan No. 1117/Kpts./SR.310/M/10/2025 — HET pupuk bersubsidi sejak 22 Oktober 2025: urea Rp1.800/kg, NPK Rp1.840/kg, organik Rp640/kg (masih menjadi acuan per November 2026)',
  bpsUbinan: 'BPS — survei ubinan padi memakai petak 2,5 × 2,5 m',
  p14: 'Perdirjen Bina Produksi Kehutanan No. P.14/VI-BIKPHH/2009 — rumus Brereton metrik kayu bulat rimba (semua jenis selain jati); diameter dibulatkan ke bawah per 1 cm, panjang ke bawah per 10 cm',
  angkaBentuk: 'Buku teks SMK Inventarisasi Hutan Kelas XI (Kurikulum 2013) — angka bentuk 0,7 lazim untuk pohon hutan alam; hutan tanaman yang dikelola intensif dapat 0,8 atau lebih',
  permenlhk23: 'Permen LHK No. 23 Tahun 2021 Pasal 15 — penyulaman paling banyak 10% (tahun berjalan), 20% (pemeliharaan I), dan 10% (pemeliharaan II) dari jumlah yang ditanam',
  alberta: 'Government of Alberta — Calibrating a backpack sprayer (total air = luas × volume semprot; jumlah tangki = total air ÷ isi tangki)',
  ppt1995: 'Pusat Penelitian Tanah (1995), Petunjuk Teknis Evaluasi Kesuburan Tanah (Laporan Teknis No. 14) — kombinasi KTK, kejenuhan basa, P₂O₅ dan K₂O HCl 25%, serta C-organik menentukan status kesuburan tanah',
  kriteriaTanah: 'Balai Penelitian Tanah, Petunjuk Teknis Analisis Kimia Tanah, Tanaman, Air, dan Pupuk (Edisi 3, BPSI Tanah dan Pupuk 2023, Lampiran 3) — batas kelas tiap parameter (/data/kriteria-tanah.json)',
  juknisOpt: 'Direktorat Perlindungan Tanaman Pangan (2018), Petunjuk Teknis Pengamatan dan Pelaporan Organisme Pengganggu Tumbuhan dan Dampak Perubahan Iklim (OPT-DPI) — kriteria intensitas serangan: ringan ≤ 25%, sedang > 25–50%, berat > 50–85%, puso > 85% (direproduksi Raihan dkk. 2023, AGRICA 16(2): 164–172, Tabel 1)',
  townsend: 'Townsend & Heuberger (1943), Plant Disease Reporter 27: 340–343 — intensitas berdasarkan skor kerusakan: Σ(n × v) ÷ (Z × N) × 100%'
};

// ------------------------------------------------------------------ satuan luas cadangan
// Dipakai bila /data/satuan.json gagal dimuat. Hanya satuan baku (SI).
export const SATUAN_BAKU = [
  { kode: 'm2', nama: 'Meter persegi (m²)', m2: 1, wilayah: 'Baku (SI)', baku: true },
  { kode: 'are', nama: 'Are', m2: 100, wilayah: 'Baku', baku: true },
  { kode: 'ha', nama: 'Hektare (ha)', m2: 10000, wilayah: 'Baku', baku: true },
  { kode: 'km2', nama: 'Kilometer persegi (km²)', m2: 1000000, wilayah: 'Baku (SI)', baku: true }
];

// ------------------------------------------------------------------ pupuk cadangan
// Salinan kadar hara dari src/data/pupuk (urea, sp-36, kcl, npk-phonska) bila /data/pupuk.json gagal dimuat.
export const PUPUK_CADANGAN = [
  { slug: 'urea', nama: 'Urea', jenis: 'anorganik-tunggal', kandungan: { N: 46 }, standar: 'SNI 2801:2010', halaman: '/pupuk/urea/' },
  { slug: 'sp-36', nama: 'SP-36', jenis: 'anorganik-tunggal', kandungan: { P2O5: 36, S: 5 }, standar: 'SNI 02-3769-2005', halaman: '/pupuk/sp-36/' },
  { slug: 'kcl', nama: 'KCl', jenis: 'anorganik-tunggal', kandungan: { K2O: 60 }, standar: 'SNI 02-2805-2005', halaman: '/pupuk/kcl/' },
  { slug: 'npk-phonska', nama: 'NPK Phonska 15-15-15', jenis: 'anorganik-majemuk', kandungan: { N: 15, P2O5: 15, K2O: 15, S: [9, 10] }, standar: 'SNI 2803:2024', halaman: '/pupuk/npk-majemuk/' }
];

// ------------------------------------------------------------------ Kc FAO-56 (Tabel 12)
// ini = Kc awal (bila baris tanaman kosong dipakai nilai kelompoknya), tengah, akhir ([a, b] = rentang tabel).
export const KC_FAO56 = [
  { id: 'padi', nama: 'Padi', ini: 1.05, tengah: 1.20, akhir: [0.90, 0.60] },
  { id: 'jagung', nama: 'Jagung (pipilan)', ini: 0.30, tengah: 1.20, akhir: [0.60, 0.35], iniKelompok: true },
  { id: 'sorgum', nama: 'Sorgum (biji)', ini: 0.30, tengah: [1.00, 1.10], akhir: 0.55, iniKelompok: true },
  { id: 'kedelai', nama: 'Kedelai', ini: 0.40, tengah: 1.15, akhir: 0.50, iniKelompok: true },
  { id: 'kacang-tanah', nama: 'Kacang tanah', ini: 0.40, tengah: 1.15, akhir: 0.60, iniKelompok: true },
  { id: 'buncis', nama: 'Buncis (polong segar)', ini: 0.50, tengah: 1.05, akhir: 0.90 },
  { id: 'ubi-kayu', nama: 'Ubi kayu (tahun pertama)', ini: 0.30, tengah: 0.80, akhir: 0.30 },
  { id: 'ubi-jalar', nama: 'Ubi jalar', ini: 0.50, tengah: 1.15, akhir: 0.65, iniKelompok: true },
  { id: 'kentang', nama: 'Kentang', ini: 0.50, tengah: 1.15, akhir: 0.75, iniKelompok: true },
  { id: 'tomat', nama: 'Tomat', ini: 0.60, tengah: 1.15, akhir: [0.70, 0.90], iniKelompok: true },
  { id: 'cabai', nama: 'Cabai/paprika (FAO: sweet peppers)', ini: 0.60, tengah: 1.05, akhir: 0.90, iniKelompok: true },
  { id: 'terung', nama: 'Terung', ini: 0.60, tengah: 1.05, akhir: 0.90, iniKelompok: true },
  { id: 'bawang', nama: 'Bawang (FAO: onions, dry)', ini: 0.70, tengah: 1.05, akhir: 0.75, iniKelompok: true },
  { id: 'kubis', nama: 'Kubis', ini: 0.70, tengah: 1.05, akhir: 0.95, iniKelompok: true },
  { id: 'wortel', nama: 'Wortel', ini: 0.70, tengah: 1.05, akhir: 0.95, iniKelompok: true },
  { id: 'selada', nama: 'Selada', ini: 0.70, tengah: 1.00, akhir: 0.95, iniKelompok: true },
  { id: 'bayam', nama: 'Bayam', ini: 0.70, tengah: 1.00, akhir: 0.95, iniKelompok: true },
  { id: 'mentimun', nama: 'Mentimun (konsumsi segar)', ini: 0.60, tengah: 1.00, akhir: 0.75 },
  { id: 'semangka', nama: 'Semangka', ini: 0.40, tengah: 1.00, akhir: 0.75 },
  { id: 'melon', nama: 'Melon (FAO: cantaloupe)', ini: 0.50, tengah: 0.85, akhir: 0.60 },
  { id: 'tebu', nama: 'Tebu', ini: 0.40, tengah: 1.25, akhir: 0.75 },
  { id: 'pisang', nama: 'Pisang (tahun pertama)', ini: 0.50, tengah: 1.10, akhir: 1.00 },
  { id: 'kopi', nama: 'Kopi (tanah terbuka)', ini: 0.90, tengah: 0.95, akhir: 0.95 },
  { id: 'teh', nama: 'Teh (tanpa naungan)', ini: 0.95, tengah: 1.00, akhir: 1.00 },
  { id: 'kakao', nama: 'Kakao', ini: 1.00, tengah: 1.05, akhir: 1.05 },
  { id: 'karet', nama: 'Karet', ini: 0.95, tengah: 1.00, akhir: 1.00 },
  { id: 'palem', nama: 'Palem — kelapa, kelapa sawit (FAO: palm trees)', ini: 0.95, tengah: 1.00, akhir: 1.00 },
  { id: 'jeruk', nama: 'Jeruk (tanpa penutup tanah, tajuk 70%)', ini: 0.70, tengah: 0.65, akhir: 0.70 },
  { id: 'nanas', nama: 'Nanas (tanah terbuka)', ini: 0.50, tengah: 0.30, akhir: 0.30 }
];

export const FASE_KC = [
  { id: 'awal', kunci: 'ini', nama: 'Awal (tanam sampai ±10% penutupan tanah)' },
  { id: 'tengah', kunci: 'tengah', nama: 'Tengah (tajuk penuh sampai mulai masak)' },
  { id: 'akhir', kunci: 'akhir', nama: 'Akhir (masak sampai panen)' }
];

/** ETo indikatif (mm/hari) — FAO Training Manual 3 Tabel 5, iklim lembap. */
export const ETO_KHAS = { min: 3, max: 6, lembapSedang: [3, 4], lembapPanas: [5, 6], contohBantul: [4.28, 5.73] };

/** Efisiensi aplikasi lapangan indikatif (FAO Training Manual 4, Annex I Tabel 8). */
export const EFISIENSI_IRIGASI = [
  { id: 'permukaan', nama: 'Irigasi permukaan (alur, genangan, leb)', persen: 60 },
  { id: 'sprinkler', nama: 'Sprinkler (curah)', persen: 75 },
  { id: 'tetes', nama: 'Irigasi tetes', persen: 90 }
];

// ------------------------------------------------------------------ kapur
/** Nilai setara CaCO₃ bahan murni (%), University of Delaware Cooperative Extension. */
export const KAPUR = [
  { id: 'kaptan', nama: 'Kaptan / kalsit (CaCO₃)', cce: 100 },
  { id: 'dolomit', nama: 'Dolomit (CaMg(CO₃)₂)', cce: 109 },
  { id: 'kapur-mati', nama: 'Kapur mati / padam (Ca(OH)₂)', cce: 136 },
  { id: 'kapur-tohor', nama: 'Kapur tohor (CaO)', cce: 179 }
];

// Hanya faktor yang bersumber. Faktor lain (mis. 2 × Al-dd) tidak ditemukan sumbernya; pengguna tetap dapat
// mengisinya lewat pilihan "Lainnya — isi sendiri" bila dianjurkan laboratorium atau penyuluh setempat.
export const FAKTOR_KAPUR = [
  { nilai: 1, nama: '1 × Al-dd (setara Al-dd)' },
  { nilai: 1.5, nama: '1,5 × Al-dd (Kamprath 1970, umum)' }
];

// ------------------------------------------------------------------ bahan kompos
// ka = kadar air (% bobot basah); c, n = % bobot kering. cn = rasio dari sumber (bila c diturunkan dari N × C/N).
export const BAHAN_KOMPOS = [
  { id: 'jerami-padi', nama: 'Jerami padi (kering udara)', ka: 15, n: 0.65, c: 39, sumber: ['dobermann', 'isroi', 'cornellAppB'], catatan: 'N 0,5–0,8%; C dihitung dari C/N 60 (rentang 50–70); kadar air 15% memakai padanan jerami gandum/oat kering udara (14–15%, Cornell) karena angka jerami padi belum ditemukan' },
  { id: 'sekam-padi', nama: 'Sekam padi', ka: 9.5, n: 0.78, c: 48.1, sumber: ['wu'] },
  { id: 'daun-kering', nama: 'Daun kering', ka: 35, n: 0.75, c: 50, sumber: ['cornellCn', 'cornellKa'] },
  { id: 'rumput-segar', nama: 'Rumput segar / potongan rumput', ka: 77, n: 2.4, c: 45, sumber: ['cornellCn', 'cornellKa'] },
  { id: 'serbuk-gergaji', nama: 'Serbuk gergaji', ka: 28, n: 0.1, c: 50, sumber: ['cornellAppB', 'isroi'], catatan: 'C dihitung dari C/N 500' },
  { id: 'kotoran-sapi', nama: 'Kotoran sapi segar (tanpa alas)', ka: 88.1, n: 2.14, c: 42.26, sumber: ['cornellTab6'] },
  { id: 'kotoran-kambing', nama: 'Kotoran kambing', ka: 62.4, n: 1.86, c: 27.6, sumber: ['lu'], catatan: 'C/N 14,8 dihitung dari TOC 276 g/kg dan TN 18,6 g/kg; tabel sumber mencantumkan C/N 5,0 yang tidak cocok dengan kedua angka itu' },
  { id: 'kotoran-ayam', nama: 'Kotoran ayam bercampur alas', ka: 60, n: 3.5, c: 35, sumber: ['cornellAppB', 'humanure', 'nebguide'], catatan: 'KA & N dari Cornell; C dihitung dari C/N 10 (rentang 6–15; NebGuide 4–18)' },
  { id: 'sisa-sayuran', nama: 'Sisa sayuran', ka: 85, n: 3.25, c: 39, sumber: ['nebguide', 'isroi'], catatan: 'N 2,5–4% (nilai tengah); C dihitung dari C/N 12 (rentang 11–13); kadar air 85% = batas atas rentang 30–85% untuk sisa sayuran segar' },
  { id: 'ampas-tahu', nama: 'Ampas tahu', ka: 89, n: 4.1, c: 56, sumber: ['keng'], catatan: 'C/N 13,7 dari TOC ÷ TKN yang dibulatkan (sumber mencantumkan 14,3)' }
];

export const TARGET_CN = [25, 30];
export const TARGET_KA = [50, 60];
/** Bahan penambah untuk saran: kaya N (menurunkan C/N) dan kaya C (menaikkan C/N). */
export const PENAMBAH_N = ['kotoran-ayam', 'kotoran-sapi'];
export const PENAMBAH_C = ['serbuk-gergaji', 'jerami-padi'];

// ------------------------------------------------------------------ padi & hasil
export const KA_ACUAN_GKG = 14;
export const KA_MAKS_GKP = 25;
export const RENDEMEN_BERAS = 64.02;
export const KONVERSI_GKP_GKG_BPS = 83.38;
export const UBINAN_BPS = { panjang: 2.5, lebar: 2.5 };

// ------------------------------------------------------------------ kehutanan
export const ANGKA_BENTUK = 0.7;
export const SULAM_RHL_PERSEN = 10;

// ------------------------------------------------------------------ intensitas serangan OPT
/**
 * Kriteria intensitas serangan (SUMBER.juknisOpt): batas atas inklusif, berurutan menaik; maks null = tanpa batas.
 * Pedoman ini untuk tanaman pangan; komoditas lain dapat memakai kriteria pedoman komoditasnya sendiri.
 */
export const KATEGORI_SERANGAN = [
  { id: 'ringan', nama: 'Ringan', maks: 25, teks: '≤ 25%' },
  { id: 'sedang', nama: 'Sedang', maks: 50, teks: '> 25–50%' },
  { id: 'berat', nama: 'Berat', maks: 85, teks: '> 50–85%' },
  { id: 'puso', nama: 'Puso', maks: null, teks: '> 85%' }
];
/** Skor tertinggi (Z) yang ditawarkan kalkulator: skala 0–4 dan 0–5. */
export const SKALA_SKOR = [4, 5];
export const UNIT_PENGAMATAN = ['tanaman', 'rumpun', 'batang', 'daun', 'buah', 'tongkol', 'malai', 'polong', 'umbi', 'pohon'];

// ------------------------------------------------------------------ nilai bawaan per kalkulator
export const BAWAAN = {
  'kebutuhan-tanam': { k: 'padi-sawah', luas: 1000, satuan: 'm2' },
  'populasi-tanaman': { tipe: 'persegi', satuanJarak: 'cm', a: 25, b: 25, lorong: 50, k: 2, luas: 1000, satuan: 'm2' },
  'jadwal-tanam': { k: 'padi-sawah', contohTanam: '2026-12-01', contohSemai: '2026-11-10' },
  'kebutuhan-air': { tanaman: 'jagung', fase: 'tengah', kc: 1.2, eto: 4.5, luas: 1000, satuan: 'm2', efisiensi: 60, jarakA: 75, jarakB: 20 },
  'dosis-pupuk': { mode: 'hara', N: 100, P2O5: 36, K2O: 60, luas: 1, satuan: 'ha', strategi: 'tunggal', sumberN: 'urea', sumberP: 'sp-36', sumberK: 'kcl', npk: 'npk-phonska' },
  'kebutuhan-kapur': { alDd: 2, faktor: 1.5, kedalaman: 20, bd: 1, kapur: 'kaptan', luas: 1, satuan: 'ha' },
  'kompos-cn': { bahan: [{ id: 'jerami-padi', berat: 100 }, { id: 'kotoran-sapi', berat: 100 }] },
  'larutan-semprot': { mode: 'konsentrasi', konsentrasi: 2, satuanBahan: 'ml', tangki: 16, volume: 400, dosis: 1, luas: 1000, satuan: 'm2' },
  'ubinan': { mode: 'ukuran', panjang: 2.5, lebar: 2.5, rumpun: 100, jarakA: 25, jarakB: 25, bobot: 4, ka: 25, kaAcuan: 14, rendemen: 64.02, luas: 1000, satuan: 'm2' },
  'kadar-air': { mode: 'koreksi', bobot: 1000, kaAwal: 25, kaAkhir: 14, basah: 100, kering: 86 },
  'usaha-tani': {
    luas: 1, satuan: 'ha', produksi: 6000, harga: 6500, satuanProduk: 'kg GKP',
    biaya: [
      { kategori: 'benih', uraian: 'Benih padi bersertifikat', jumlah: 25, satuan: 'kg', harga: 15000 },
      { kategori: 'pupuk', uraian: 'Urea bersubsidi (HET)', jumlah: 200, satuan: 'kg', harga: 1800 },
      { kategori: 'pupuk', uraian: 'NPK bersubsidi (HET)', jumlah: 300, satuan: 'kg', harga: 1840 },
      { kategori: 'pupuk', uraian: 'Pupuk organik bersubsidi (HET)', jumlah: 500, satuan: 'kg', harga: 640 },
      { kategori: 'pestisida', uraian: 'Pestisida terdaftar sesuai label', jumlah: 1, satuan: 'paket', harga: 600000 },
      { kategori: 'tenaga', uraian: 'Tenaga kerja: semai, tanam, pemeliharaan, panen', jumlah: 60, satuan: 'HOK', harga: 100000 },
      { kategori: 'alat', uraian: 'Sewa traktor olah tanah', jumlah: 1, satuan: 'ha', harga: 1200000 },
      { kategori: 'sewa', uraian: 'Sewa lahan satu musim', jumlah: 1, satuan: 'musim', harga: 4000000 }
    ]
  },
  'bibit-pohon': { p: '', tipe: 'persegi', a: 3, b: 3, luas: 1, satuan: 'ha', sulam: 10, cadangan: 0 },
  'volume-kayu': { mode: 'berdiri', d: 30, t: 15, f: 0.7, dp: 32, du: 28, dm: '', L: 4, harga: '' },
  'konversi-luas': { nilai: 1, satuan: 'ha', hasil: 6, hasilSatuan: 't/ha' },
  // Halaman: /kalkulator/status-kesuburan-tanah/ (id modul berbeda dengan slug halaman, lihat HALAMAN_KALKULATOR).
  // Contoh kedua di halaman (tanah masam miskin hara) memakai contohRendah.
  'status-kesuburan': { ktk: 26, kb: 65, p2o5: 45, k2o: 45, c: 2.5, ph: 6, contohRendah: { ktk: 12, kb: 25, p2o5: 12, k2o: 8, c: 1.2, ph: 4.8 } },
  'intensitas-serangan': { mode: 'mutlak', n: 8, total: 50, unit: 'tanaman', skala: 4, skor: [5, 6, 7, 4, 3] }
};

/** Kalkulator yang slug halamannya berbeda dengan id modulnya (id → slug di /kalkulator/<slug>/). */
export const HALAMAN_KALKULATOR = { 'status-kesuburan': 'status-kesuburan-tanah' };

export const KATEGORI_BIAYA = [
  { id: 'benih', nama: 'Benih/bibit' },
  { id: 'pupuk', nama: 'Pupuk' },
  { id: 'pestisida', nama: 'Pestisida' },
  { id: 'tenaga', nama: 'Tenaga kerja (HOK × upah)' },
  { id: 'sewa', nama: 'Sewa lahan' },
  { id: 'alat', nama: 'Alat & mesin' },
  { id: 'lainnya', nama: 'Lainnya' }
];
