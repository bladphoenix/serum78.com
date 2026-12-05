# Skema Data Serum78

Data terstruktur di `src/data/` adalah **sumber tunggal kebenaran**: dipakai panel halaman, kalkulator,
unduhan CSV/JSON, API, dan aplikasi pendataan. Satu berkas = satu objek; nama berkas = `slug`.
Semua angka memakai titik desimal JSON (`12.5`). Rentang ditulis `[min, max]`; nilai tunggal boleh
angka biasa atau `[x, x]`. Kunci yang diawali `_` diabaikan. Semua koleksi wajib `sumber` (min. 1):
`[{ "judul": "...", "penerbit": "...", "tahun": 2020, "url": "https://..." }]` — `url` hanya bila
benar-benar terlihat di hasil pencarian. Validasi: `node build/build.mjs --check`.

Rumus bersama ada di `src/assets/js/agro.js` (jangan diubah; laporkan bila ada kekurangan).

## komoditas — `src/data/komoditas/<slug>.json`

Contoh lengkap: `src/data/komoditas/padi-sawah.json`.

```jsonc
{
  "slug": "jagung",
  "nama": "Jagung hibrida",                 // wajib
  "nama_latin": "Zea mays L.",
  "famili": "Poaceae",
  "kelompok": "pangan",                     // wajib: pangan | hortikultura | perkebunan
  "kategori": "Serealia",                   // bebas, mis. "Sayuran buah", "Penyegar"
  "tipe_tanaman": "semusim",                // semusim | tahunan
  "halaman": "/pangan/jagung/",             // wajib: URL artikel utama
  "ringkas": "Satu kalimat deskripsi.",
  "umur_panen": { "min": 95, "max": 110, "satuan": "hari", "keterangan": "setelah tanam (HST)" },
  "umur_ekonomis_tahun": [20, 25],          // tanaman tahunan
  "syarat_tumbuh": {
    "ketinggian_mdpl": [0, 1000], "suhu_c": [23, 30], "curah_hujan_mm_th": [1000, 2500],
    "ph": [5.6, 7.5], "kelembapan_persen": [70, 80],
    "penyinaran": "teks", "drainase": "teks",
    "tanah_cocok": ["latosol", "aluvial"],  // slug dari src/data/tanah/
    "catatan": "teks"
  },
  "pola_tanam": [                           // wajib, minimal 1; tandai satu "default": true
    { "id": "baris-75x20", "nama": "Baris 75 × 20 cm (1 benih/lubang)", "tipe": "persegi",
      "jarak_cm": [75, 20], "isi_per_lubang": [1, 1], "satuan_tanam": "tanaman", "default": true,
      "keterangan": "teks" },
    { "id": "legowo-2-1", "nama": "Jajar legowo 2:1 (…)", "tipe": "legowo",
      "jarak_cm": [40, 20], "lorong_cm": 100, "baris_per_unit": 2, "isi_per_lubang": [1, 1] },
    { "id": "segitiga-9m", "nama": "Segitiga 9 m", "tipe": "segitiga", "jarak_m": [9],
      "satuan_tanam": "pohon", "populasi_ha": 143 }
  ],
  "benih": {
    "bahan_tanam": "benih",                 // kata benda yang ditanam: benih | bibit | umbi | stek | setek | bibit okulasi …
    "satuan_benih": "benih",                // dipakai label "gram benih"
    "kebutuhan_kg_ha": [15, 20],            // berat benih per ha (bila relevan)
    "bobot_1000_butir_g": [250, 350],
    "daya_tumbuh_min_persen": 90,
    "sulam_persen": 10,                     // cadangan sulaman (penting untuk tanaman tahunan)
    "persemaian": "teks", "keterangan": "teks"
  },
  "pupuk": {
    "basis": "ha",                          // ha | pohon
    "sumber": "Teks sumber anjuran (tampil di panel)",
    "anorganik": [ { "pupuk": "urea", "dosis": [300, 350], "satuan": "kg/ha", "waktu": "teks" } ],
    "alternatif": [ { "nama": "Berbasis NPK", "anorganik": [ … ] } ],
    "organik": [ { "pupuk": "pupuk-kandang", "dosis": [2, 5], "satuan": "t/ha", "waktu": "teks" } ],
    "kapur": { "pupuk": "dolomit", "dosis": [1, 2], "satuan": "t/ha", "syarat": "bila pH < 5,5" },
    "jadwal": [ { "waktu": "7–10 HST", "rincian": "teks" } ],
    "keterangan": "teks"
  },
  "air": { "kebutuhan": "teks", "kritis": "teks (fase kritis)" },
  "hasil": { "potensi": [8, 12], "satuan": "t/ha", "bentuk": "pipilan kering" },
  "opt_utama": { "hama": ["…"], "penyakit": ["…"] },
  "varietas": [ { "nama": "…", "keterangan": "…" } ],
  "sumber": [ … ]                           // wajib
}
```

### Pola tanam (`tipe`)
| tipe | kunci | rumus titik tanam per m² |
|---|---|---|
| `persegi` | `jarak_cm: [antarbaris, dalam baris]` atau `jarak_m` | 10.000 ÷ (a × b) |
| `segitiga` | `jarak_cm: [s]` atau `jarak_m: [s]` | 10.000 ÷ (s² × 0,866) |
| `legowo` / `baris-ganda` | `jarak_cm: [a, b]`, `lorong_cm`, `baris_per_unit` (k); opsional `dalam_baris_cm: [b1…bk]` | Σ(100 ÷ bᵢ) × 100 ÷ ((k−1)·a + L) |

`populasi_ha` (opsional) mengunci populasi resmi dari sumber; build memperingatkan bila berbeda > 6%
dari rumus. `isi_per_lubang` = jumlah bibit/benih per lubang/rumpun. `satuan_tanam` = kata untuk
satu titik tanam (rumpun, tanaman, pohon, lubang, rumpun anakan, …).

### Satuan dosis pupuk yang dikenali
`kg/ha`, `t/ha`, `g/m2`, `kg/m2`, `g/tanaman`, `g/pohon`, `kg/pohon`, `g/lubang`, `kg/lubang`,
`g/rumpun`, ditambah akhiran `/tahun`, `/musim`, `/aplikasi` (mis. `kg/pohon/tahun`). Dosis per
tanaman/pohon dikonversi ke per ha memakai populasi pola default. Untuk tanaman tahunan pakai
`"basis": "pohon"` dan dosis per pohon per tahun **untuk satu umur acuan** (sebut umurnya di
`keterangan`, mis. "tanaman menghasilkan umur 9–13 tahun"); rincian per umur tulis sebagai tabel di
artikel.

### Hasil
`satuan`: `t/ha` (dikonversi otomatis ke kg/m²), atau satuan lain bebas: `t TBS/ha/tahun`,
`kg/pohon/tahun`, `kg kering/ha/tahun` … `bentuk`: GKG, pipilan kering, umbi segar, biji kering,
TBS, kopi beras, dll.
- `label` (opsional): ganti label "Potensi hasil", mis. `"Produktivitas"` bila angkanya hasil teramati.
- `rata_nasional` (opsional): `{ "nilai": 5.32, "satuan": "t/ha", "bentuk": "GKG", "tahun": 2025, "sumber": "BPS" }`
  — tampil di panel `per-m2` (dikonversi per m² bila t/ha), tabel perbandingan, dan dataset.

### Kunci tambahan pola tanam
- `tanaman_per_lubang` (opsional, `[min, max]`): tanaman yang dipelihara setelah penjarangan.
  `isi_per_lubang` = jumlah **benih/bibit yang ditanam** per lubang.
- `keterangan`: teks bebas.

### Catatan perhitungan hara
Panel menjumlahkan hara dari `kandungan` pupuk, **kecuali Cl dan Na** (ikut terbawa KCl/borat,
bukan tujuan pemupukan). Satuan dosis per titik juga mengenali `tiang` (mis. `kg/tiang/tahun`).

## pupuk — `src/data/pupuk/<slug>.json`

```jsonc
{
  "slug": "za", "nama": "ZA (amonium sulfat)", "nama_lain": ["…"],
  "jenis": "anorganik-tunggal",   // anorganik-tunggal | anorganik-majemuk | pembenah | kapur | mikro | daun | organik | hayati | zpt
  "rumus": "(NH₄)₂SO₄",
  "ringkas": "Satu kalimat.",
  "kandungan": { "N": 21, "S": 24 },   // persen. Kunci: N P2O5 K2O S CaO Ca MgO Mg SiO2 B Zn Cu Fe Mn Mo Cl Na C_organik CN CaCO3 …
  "bentuk": "Kristal", "warna": "…", "reaksi_tanah": "Masam", "higroskopis": true, "kelarutan": "…",
  "standar": "SNI …",
  "subsidi": { "status": true, "het_rp_kg": 0, "dasar": "Kepmentan No …", "berlaku_sejak": "2025-10-22", "catatan": "…" },
  "kegunaan": "…", "cara_aplikasi": "…", "perhatian": "…",
  "halaman": "/pupuk/za/",
  "sumber": [ … ]
}
```
Fosfor dan kalium ditulis sebagai oksida (`P2O5`, `K2O`) sesuai label pupuk Indonesia. Pupuk organik:
isi `kandungan` dengan rentang khas (mis. `"N": [1.0, 2.5]`, `"C_organik": [15, 25]`, `"CN": [10, 20]`).
Kapur & pembenah: `setara_caco3_persen` (nilai setara CaCO₃, %) dipakai panel dan kalkulator kebutuhan kapur.
Panel profil memakai id `profil-pupuk-<slug>`, jadi beberapa profil boleh dipasang di satu halaman.

## tanah — `src/data/tanah/<slug>.json`

```jsonc
{
  "slug": "andosol", "nama": "Andosol", "nama_lain": ["Tanah vulkanis"],
  "klasifikasi": { "usda": "Andisols", "fao_wrb": "Andosols", "nasional": "Andosol (PPT 1983)" },
  "ringkas": "…", "bahan_induk": "Abu/tuf vulkanis", "warna": "…", "tekstur": "…",
  "ph": [4.5, 6.0], "kesuburan": "Sedang–tinggi", "bahan_organik": "Tinggi", "ktk": "Tinggi",
  "kejenuhan_basa": "…", "drainase": "Baik",
  "ciri": ["…"], "kendala": ["…"], "pengelolaan": ["…"],
  "cocok_untuk": ["teh", "kopi-arabika", "kentang", "kubis"],   // slug komoditas (lihat RENCANA)
  "cocok_pohon": ["jati", "pinus"],                             // opsional: slug pohon
  // klasifikasi.nasional tampil sebagai "Sistem nasional" di panel
  "sebaran": ["Jawa Barat", "…"],
  "luas": { "nilai": 5.4, "satuan": "juta ha", "sumber": "…" },  // hanya bila bersumber
  "halaman": "/tanah/andosol/",
  "sumber": [ … ]
}
```

## hara — `src/data/hara/<slug>.json`

```jsonc
{
  "slug": "nitrogen", "nama": "Nitrogen", "simbol": "N",
  "kelompok": "makro-primer",   // non-mineral | makro-primer | makro-sekunder | mikro | bermanfaat
  "ringkas": "…",
  "bentuk_diserap": ["NO₃⁻ (nitrat)", "NH₄⁺ (amonium)"],
  "mobilitas": "Mobil",          // Mobil | Imobil | Agak mobil
  "lokasi_gejala": "Daun tua",
  "fungsi": ["…"], "gejala_kekurangan": ["…"], "gejala_kelebihan": ["…"], "penyebab_kekurangan": ["…"],
  "sumber_pupuk": ["urea", "za", "npk-phonska"],     // slug pupuk
  "kadar_cukup_jaringan": "2,5–4,0% (daun, umum)",   // opsional, bila bersumber
  "halaman": "/hara/nitrogen/",
  "sumber": [ … ]
}
```

## pohon — `src/data/pohon/<slug>.json`

```jsonc
{
  "slug": "jati", "nama": "Jati", "nama_latin": "Tectona grandis L.f.", "famili": "Lamiaceae",
  "nama_lain": ["…"], "ringkas": "…",
  "syarat_tumbuh": { "ketinggian_mdpl": [0, 700], "curah_hujan_mm_th": [1200, 2500], "suhu_c": [22, 32],
                     "ph": [6.0, 8.0], "tanah_cocok": ["renzina", "grumusol"], "catatan": "…" },
  "jarak_tanam": [ { "id": "3x3", "nama": "3 × 3 m", "tipe": "persegi", "jarak_m": [3, 3], "default": true } ],
  "daur_tahun": [20, 40],
  "riap": { "nilai": [10, 20], "satuan": "m³/ha/tahun", "keterangan": "…" },
  "kayu": { "berat_jenis": [0.62, 0.75], "kelas_awet": "II", "kelas_kuat": "II", "kegunaan": ["…"] },
  "kegunaan": ["…"], "perbanyakan": "…", "hama_penyakit": ["…"],
  "benih": { "bobot_1000_butir_g": 600, "butir_per_kg": 1600, "perlakuan": "…", "daya_kecambah_persen": 70, "keterangan": "…" },
  // opsional: riap.keterangan, kayu.keterangan, jarak_tanam[].satuan_tanam (pohon|rumpun|propagul), jarak_tanam[].keterangan
  "halaman": "/kehutanan/jati/",
  "sumber": [ … ]
}
```

## statistik — `src/data/statistik/<slug>.json`

```jsonc
{
  "slug": "padi-nasional-tahunan",
  "judul": "Luas panen, produksi, dan produktivitas padi nasional",
  "deskripsi": "…",
  "kategori": "pangan",          // pangan | hortikultura | perkebunan | kehutanan | lahan | tanah | pupuk | ekonomi | lainnya
  "sumber": { "nama": "Badan Pusat Statistik", "judul": "…", "url": "https://…", "diakses": "2026-11-19" },
  "tahun": [2019, 2025],
  "kolom": [
    { "id": "tahun", "label": "Tahun", "tipe": "teks" },
    { "id": "produksi", "label": "Produksi", "satuan": "ton GKG", "tipe": "angka", "desimal": 0 }
  ],
  "baris": [ { "tahun": "2024", "produksi": 53142726 } ],
  "grafik": { "x": "tahun", "y": "produksi", "judul": "Produksi padi", "urut": "turun", "batas": 20 },
  "halaman": "/riset/statistik-pertanian-indonesia/",
  "catatan": "Angka sementara/tetap, definisi, dsb."
}
```
Setiap baris hanya boleh memakai `id` kolom yang didefinisikan. Angka statistik wajib persis dari
sumber resmi terbaru (sebut tahun & status angka: sementara/tetap).

## kriteria — `src/data/kriteria/kriteria-tanah.json`

Kriteria penilaian hasil uji tanah (dipakai panel `kriteria-tanah` **dan aplikasi** untuk tafsir
otomatis). `parameter[]`: `{ id, label, satuan, metode, kelas: [{ label, teks, min?, max? }],
kelas_khusus? }`. Aturan baca (sama di aplikasi `app/lib/tafsir-tanah.mjs` dan `kelasParameter()` di
`src/assets/js/kesuburan.js`): kelas berurutan menaik; nilai masuk kelas i bila lebih kecil dari `min` kelas i+1 (bila kelas
berikutnya tanpa `min`: nilai ≤ `max` kelas i); kelas terakhir menampung sisanya — jadi nilai di celah antarbatas (mis. 0,9995
di antara max 0,999 dan min 1,0) masuk kelas bawah. Id parameter dipakai aplikasi: `ph_h2o c_organik n_total cn p2o5_hcl p2o5_bray
p2o5_olsen k2o_hcl ktk k_dd ca_dd mg_dd na_dd kb kej_al dhl` — **jangan ganti id**.

`src/data/kriteria/status-kesuburan-ppt.json` — aturan status kesuburan tanah Pusat Penelitian Tanah (1995): kombinasi KTK × KB ×
(P₂O₅, K₂O, C-organik). Skema di `docs/SPEK-PETA-POTENSI.md` §2; kelengkapannya diperiksa saat build dengan `periksaAturan()`.

## Data modul baru (rincian skema di spesifikasinya)

- `src/data/opt/<slug>.json` — satu organisme pengganggu tanaman per berkas (`docs/SPEK-OPT.md` §1).
- `src/data/wilayah/provinsi.json`, `kabupaten.json` — 38 provinsi & 514 kabupaten/kota; `src/data/peta/indonesia-provinsi*.json` —
  geometri peta; `src/data/potensi/_konfigurasi.json` (bobot, transformasi, batas nilai baku, kepekaan, mutu data, komoditas) dan
  `lahan-provinsi.json` (kesuburan & kondisi tanah per provinsi) — `docs/SPEK-PETA-POTENSI.md` §1–§3.
- Statistik hortikultura (`bawang-merah-provinsi`, `cabai-besar-provinsi`, `cabai-rawit-provinsi`): selain kolom 2025 juga
  `produksi_sebelumnya` (2024), `luas_panen_sebelumnya` (2024), `produksi_2023`, `luas_panen_2023` — dipakai produktivitas gabungan
  2023–2025 di peta potensi (`produktivitas_gabungan` di konfigurasi).

## satuan — `src/data/satuan.json`

`{ "sumber": "teks", "catatan": "teks", "rujukan": [{ "judul", "penerbit", "diakses", "url" }], "luas": [ { "kode": "bata", "nama": "Bata", "m2": 14, "wilayah": "…", "keterangan": "…", "baku": false } ] }`
Kode `m2 are ha km2` wajib ada (baku). Kode lokal huruf kecil tanpa spasi. `sumber` tetap string
(dipakai build & kalkulator); `rujukan` dan `catatan` tampil di halaman dataset satuan.

Kriteria tanah: `rujukan` (array) dan `parameter[].catatan` (opsional) tampil di bawah panel.

## glosarium — `src/data/glosarium/<kunci-agen>.json`

`[ { "istilah": "Ubinan", "definisi": "…", "lihat": "/riset/ubinan/" } ]`
