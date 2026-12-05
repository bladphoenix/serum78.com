# Rencana Halaman & Kepemilikan Berkas

Setiap baris = satu halaman `src/content/<bagian>/<slug>.html` → URL `/<bagian>/<slug>/`.
Format: `slug` — topik ringkas *(grup)*. Halaman boleh saling menautkan walaupun belum selesai.
Kolom **Data** = berkas `src/data/...` yang menjadi tanggung jawab agen yang sama.
Kunci agen dipakai untuk nama berkas glosarium: `src/data/glosarium/<kunci>.json`.

---

## tanah-jenis — Tanah: pengenalan & jenis tanah
Halaman (`src/content/tanah/`):
- `_index` — pengantar bagian Tanah (ringkas, tautkan semua grup)
- `apa-itu-tanah` — pembentukan tanah, komponen (mineral, air, udara, bahan organik), profil & horizon O-A-B-C-R *(Mengenal Tanah)*
- `klasifikasi-tanah` — sistem nasional (PPT 1983/Dudal-Soepraptohardjo), USDA Soil Taxonomy, FAO-WRB, tabel padanan *(Mengenal Tanah)*
- `jenis-tanah-indonesia` — ikhtisar 12 jenis + tabel perbandingan + sebaran per pulau *(Jenis Tanah Indonesia)*
- `aluvial` `andosol` `grumusol` `latosol` `litosol` `mediteran` `organosol` `podsolik-merah-kuning` `podsol` `regosol` `renzina` `laterit` *(Jenis Tanah Indonesia)*

Data: `src/data/tanah/{aluvial,andosol,grumusol,latosol,litosol,mediteran,organosol,podsolik-merah-kuning,podsol,regosol,renzina,laterit}.json`

## tanah-lahan — Tanah: sifat, uji tanah, lahan khusus, konservasi
- `sifat-fisik-tanah` — tekstur & segitiga tekstur, struktur, berat isi, porositas, warna, air tersedia *(Sifat & Kesuburan Tanah)*
- `sifat-kimia-tanah` — pH, KTK, kejenuhan basa, C-organik, N-P-K, Al, salinitas *(Sifat & Kesuburan Tanah)*
- `biologi-tanah` — mikroorganisme, cacing, mikoriza, siklus hara *(Sifat & Kesuburan Tanah)*
- `bahan-organik-tanah` *(Sifat & Kesuburan Tanah)*
- `kesuburan-tanah` — konsep, hukum minimum, faktor pembatas *(Sifat & Kesuburan Tanah)*
- `ph-tanah-dan-pengapuran` — kemasaman, Al-dd, kebutuhan kapur, dolomit vs kaptan *(Sifat & Kesuburan Tanah)*
- `uji-tanah` — cara mengambil contoh tanah (pola, jumlah titik, kedalaman), pilihan uji: lab, PUTS, PUTK *(Uji Tanah)*
- `puts-dan-putk` — Perangkat Uji Tanah Sawah & Kering: cara pakai & rekomendasi *(Uji Tanah)*
- `membaca-hasil-uji-tanah` — tafsir hasil lab + panel `kriteria-tanah` + contoh *(Uji Tanah)*
- `lahan-sawah` *(Lahan Khusus)*
- `lahan-kering-masam` *(Lahan Khusus)*
- `lahan-kering-iklim-kering` — NTT/NTB/Sulawesi, pengelolaan air & tanah *(Lahan Khusus)*
- `lahan-gambut` — karakter, tingkat kematangan, pengelolaan air, larangan bakar, regulasi *(Lahan Khusus)*
- `lahan-rawa-pasang-surut` — tipe luapan A–D, sulfat masam, tata air *(Lahan Khusus)*
- `lahan-salin-dan-pasir-pantai` *(Lahan Khusus)*
- `lahan-bekas-tambang` *(Lahan Khusus)*
- `konservasi-tanah-dan-air` — erosi, teras, guludan, rorak, mulsa, tanaman penutup *(Konservasi & Kesesuaian Lahan)*
- `kesesuaian-lahan` — kelas S1/S2/S3/N, faktor pembatas, contoh *(Konservasi & Kesesuaian Lahan)*

Data: **verifikasi & koreksi** `src/data/kriteria/kriteria-tanah.json` (jangan ganti `id` parameter).

## hara — Unsur hara
- `_index`
- `unsur-hara-esensial` — 17 unsur, kriteria esensial, tabel ringkas *(Dasar)*
- `bentuk-dan-serapan-hara` — aliran massa, difusi, intersepsi akar; pengaruh pH terhadap ketersediaan *(Dasar)*
- `serapan-hara-tanaman` — kebutuhan/terangkut hara per ton hasil berbagai komoditas *(Dasar)*
- `nitrogen` `fosfor` `kalium` *(Hara Makro Primer)*
- `kalsium` `magnesium` `belerang` *(Hara Makro Sekunder)*
- `besi` `mangan` `seng` `tembaga` `boron` `molibdenum` `klor` `nikel` *(Hara Mikro)*
- `silikon` `hara-bermanfaat-lainnya` (Na, Co, Se, Al) *(Hara Bermanfaat)*
- `gejala-kekurangan-hara` — kunci diagnosis (daun tua vs muda, pola klorosis), tabel *(Diagnosis)*
- `keracunan-hara` — keracunan Al, Fe (sawah), Mn, B; salinitas *(Diagnosis)*

Data: `src/data/hara/{nitrogen,fosfor,kalium,kalsium,magnesium,belerang,besi,mangan,seng,tembaga,boron,molibdenum,klor,nikel,silikon}.json`

## pupuk-anorganik — Pupuk anorganik, pembenah, mikro
- `urea` `za` `sp-36` `tsp` `fosfat-alam` `kcl` `zk` *(Pupuk Tunggal)*
- `npk-majemuk` — NPK Phonska, NPK 16-16-16, NPK bersubsidi (formula terbaru), DAP, MAP, KNO₃; cara membaca kode N-P-K *(Pupuk Majemuk)*
- `dolomit` `kapur-pertanian` `kieserit` `gipsum` *(Pembenah & Kapur)*
- `pupuk-mikro` — borat, ZnSO₄, CuSO₄, chelate *(Pupuk Mikro & Daun)*
- `pupuk-daun` *(Pupuk Mikro & Daun)*
- `zat-pengatur-tumbuh` — auksin, giberelin, sitokinin, etilen; ZPT alami *(Pupuk Mikro & Daun)*

Data: **perluas & verifikasi** `urea`, `sp-36`, `kcl`, `npk-phonska` (sudah ada); buat
`za tsp fosfat-alam zk npk-16-16-16 npk-subsidi dap kno3 dolomit kaptan kieserit gipsum borat` di `src/data/pupuk/`.
(`npk-subsidi` = formula NPK bersubsidi yang berlaku; tetapkan nama & kandungan sesuai regulasi terbaru.)

## pupuk-organik — Prinsip pemupukan, organik, hayati, kebijakan
- `_index`
- `prinsip-pemupukan-4t` — tepat jenis, dosis, waktu, cara *(Prinsip Pemupukan)*
- `cara-menghitung-dosis-pupuk` — contoh hitungan hara→pupuk, per ha→per m²→per tanaman, campuran *(Prinsip Pemupukan)*
- `pemupukan-berimbang` *(Prinsip Pemupukan)*
- `rekomendasi-pupuk-spesifik-lokasi` — regulasi dosis per kecamatan, PUTS, alat bantu resmi *(Prinsip Pemupukan)*
- `bagan-warna-daun` — BWD untuk padi *(Prinsip Pemupukan)*
- `pencampuran-pupuk` — kompatibilitas & tabel *(Prinsip Pemupukan)*
- `kompos` — cara membuat (steps), bahan, C/N, ciri matang *(Pupuk Organik)*
- `pupuk-kandang` — sapi, kambing, ayam: kandungan & dosis *(Pupuk Organik)*
- `bokashi` `pupuk-organik-cair` `mol-mikroorganisme-lokal` `vermikompos` `pupuk-hijau` `biochar-dan-arang-sekam` *(Pupuk Organik)*
- `pupuk-hayati` — Rhizobium, Azotobacter, Azospirillum, pelarut fosfat, mikoriza, PGPR, Trichoderma *(Pupuk Hayati)*
- `pupuk-bersubsidi` — regulasi & HET terbaru, jenis, syarat penerima, cara tebus *(Kebijakan Pupuk)*
- `mengenali-pupuk-palsu` *(Kebijakan Pupuk)*

Data: `src/data/pupuk/{pupuk-kandang,kompos,bokashi,pupuk-organik-cair,vermikompos,biochar,pupuk-organik-granul,pupuk-hayati}.json`

## pangan — Tanaman pangan
- `_index` (gunakan panel `komoditas-tabel` dengan `data-kelompok="pangan"`)
- `padi` **(sudah ada — tinjau, verifikasi, perkaya; pertahankan struktur & panel)** *(Padi)*
- `padi-jajar-legowo` — tipe 2:1, 4:1 (tipe 1 & 2), populasi, cara tanam, alat caplak *(Padi)*
- `persemaian-padi` — persemaian basah, kering, dapog (transplanter) *(Padi)*
- `padi-gogo` *(Padi)*
- `padi-lahan-rawa` *(Padi)*
- `hama-penyakit-padi` *(Padi)*
- `panen-pascapanen-padi` — GKP, GKG, beras, rendemen, HPP gabah terbaru *(Padi)*
- `jagung` `sorgum` *(Serealia)*
- `kedelai` `kacang-tanah` `kacang-hijau` *(Kacang-kacangan)*
- `ubi-kayu` `ubi-jalar` `porang` `talas` *(Umbi-umbian)*

Data: **verifikasi & perkaya** `src/data/komoditas/padi-sawah.json`; buat `padi-gogo jagung sorgum kedelai kacang-tanah kacang-hijau ubi-kayu ubi-jalar porang talas`.

## horti-sayur — Hortikultura: sayuran
- `_index` (pengantar Hortikultura; panel `komoditas-tabel` `data-kelompok="hortikultura"`)
- `cabai-merah` `cabai-rawit` `tomat` `terung` `mentimun` *(Sayuran Buah)*
- `bawang-merah` `bawang-putih` `kentang` `wortel` *(Sayuran Umbi & Lapis)*
- `kubis` `sawi-dan-pakcoy` `kangkung` `bayam` `selada` *(Sayuran Daun)*
- `kacang-panjang` `buncis` *(Kacang Sayur)*

Data: `src/data/komoditas/{cabai-merah,cabai-rawit,tomat,terung,mentimun,bawang-merah,bawang-putih,kentang,wortel,kubis,sawi,kangkung,bayam,selada,kacang-panjang,buncis}.json` (halaman `sawi` = `/hortikultura/sawi-dan-pakcoy/`)

## horti-buah — Hortikultura: buah & tanaman obat
- `pisang` `mangga` `jeruk` `durian` `alpukat` `pepaya` `nanas` `semangka` `melon` `salak` `buah-naga` `rambutan` `manggis` `kelengkeng` *(Buah-buahan)*
- `jahe` `kunyit` `temulawak` *(Tanaman Obat)*

Data: `src/data/komoditas/{pisang,mangga,jeruk,durian,alpukat,pepaya,nanas,semangka,melon,salak,buah-naga,rambutan,manggis,kelengkeng,jahe,kunyit,temulawak}.json`

## perkebunan — Perkebunan
- `_index` (panel `komoditas-tabel` `data-kelompok="perkebunan"`)
- `kelapa-sawit` `karet` `kelapa` `tebu` *(Tanaman Industri)*
- `kopi-arabika` `kopi-robusta` `kakao` `teh` *(Penyegar)*
- `cengkeh` `lada` `pala` `kayu-manis` `vanili` *(Rempah)*
- `nilam` `jambu-mete` `aren` `tembakau` *(Atsiri & Lainnya)*

Data: `src/data/komoditas/{kelapa-sawit,karet,kelapa,tebu,kopi-arabika,kopi-robusta,kakao,teh,cengkeh,lada,pala,kayu-manis,vanili,nilam,jambu-mete,aren,tembakau}.json`

## hutan-jenis — Kehutanan: jenis pohon
- `jati` `sengon` `mahoni` `akasia` `eukaliptus` `gmelina` `jabon` `pinus` `meranti` `sungkai` `mangrove` `bambu` `kayu-putih` `gaharu` `cendana` *(Jenis Pohon)*

Data: `src/data/pohon/{jati,sengon,mahoni,akasia,eukaliptus,gmelina,jabon,pinus,meranti,sungkai,mangrove,bambu,kayu-putih,gaharu,cendana}.json`

## hutan-sistem — Kehutanan: sistem & pengelolaan
- `_index`
- `hutan-indonesia` — fungsi kawasan (konservasi, lindung, produksi), luas, ekosistem *(Dasar Kehutanan)*
- `silvikultur` — sistem TPTI, TPTJ, THPB, tebang pilih *(Silvikultur)*
- `persemaian-dan-pembibitan` — bedeng tabur/sapih, media, naungan, seleksi bibit siap tanam *(Silvikultur)*
- `penanaman-pohon` — lubang tanam, ajir, pola, waktu, pupuk dasar *(Silvikultur)*
- `pemeliharaan-tegakan` — penyiangan, pendangiran, pemupukan, pemangkasan, penjarangan *(Silvikultur)*
- `pengukuran-pohon-dan-inventarisasi` — DBH 1,3 m, tinggi, volume, plot, tabel volume *(Pengelolaan & Pengukuran)*
- `hutan-rakyat` *(Pengelolaan & Pengukuran)*
- `agroforestri` *(Hutan & Masyarakat)*
- `perhutanan-sosial` — skema HD, HKm, HTR, HA, kemitraan; cara mengajukan *(Hutan & Masyarakat)*
- `hasil-hutan-bukan-kayu` *(Hutan & Masyarakat)*
- `rehabilitasi-hutan-dan-lahan` *(Perlindungan & Regulasi)*
- `kebakaran-hutan-dan-lahan` *(Perlindungan & Regulasi)*
- `kawasan-hutan-dan-perizinan` — status kawasan, perizinan berusaha, legalitas & tata usaha kayu (SVLK) *(Perlindungan & Regulasi)*

## budidaya-proses — Budidaya: proses inti
- `pengolahan-tanah` *(Lahan & Benih)*
- `benih-dan-varietas` — kelas benih & warna label, sertifikasi, uji daya kecambah sederhana *(Lahan & Benih)*
- `pembibitan-dan-persemaian` *(Lahan & Benih)*
- `perbanyakan-vegetatif` — stek, cangkok, okulasi, sambung, kultur jaringan *(Lahan & Benih)*
- `jarak-tanam-dan-populasi` — rumus semua pola + diagram + tabel contoh *(Penanaman)*
- `teknik-penanaman` — tugal, tabur, pindah tanam, waktu tanam, penyulaman *(Penanaman)*
- `irigasi-dan-pengairan` — kebutuhan air, irigasi permukaan, tetes, sprinkler, AWD, drainase *(Air & Iklim)*
- `pengendalian-hama-terpadu` *(Hama, Penyakit & Gulma)*
- `pestisida-aman` — golongan, formulasi, membaca label, konsentrasi, APD, penyimpanan *(Hama, Penyakit & Gulma)*
- `pestisida-nabati` *(Hama, Penyakit & Gulma)*
- `penyakit-tanaman` — jamur, bakteri, virus, nematoda *(Hama, Penyakit & Gulma)*
- `gulma-dan-pengendaliannya` *(Hama, Penyakit & Gulma)*
- `panen-dan-pascapanen` — indeks panen, kadar air, pengeringan, sortasi, penyimpanan, susut *(Panen & Pascapanen)*

## budidaya-sistem — Budidaya: alur, iklim, sistem, usaha tani
- `_index`
- `alur-budidaya-lengkap` — dari pemilihan lahan sampai pemasaran, menautkan semua bab *(Alur Budidaya)*
- `iklim-dan-agroklimat` — Oldeman, Schmidt-Ferguson, ketinggian & suhu, El Niño/La Niña *(Air & Iklim)*
- `kalender-tanam` — musim tanam, KATAM Terpadu, pranata mangsa *(Air & Iklim)*
- `pola-tanam-dan-rotasi` — tumpang sari, tumpang gilir, rotasi, indeks pertanaman *(Sistem Pertanian)*
- `pertanian-organik` — prinsip, SNI, sertifikasi *(Sistem Pertanian)*
- `hidroponik` — sistem, nutrisi AB mix, EC/ppm, pH *(Sistem Pertanian)*
- `pertanian-perkotaan` — pekarangan, vertikultur, polybag *(Sistem Pertanian)*
- `mekanisasi-pertanian` — alsintan & kapasitas kerja *(Sistem Pertanian)*
- `analisis-usaha-tani` — biaya, penerimaan, R/C, B/C, BEP, contoh 1 ha *(Usaha Tani & Kelembagaan)*
- `pemasaran-hasil-pertanian` *(Usaha Tani & Kelembagaan)*
- `kelembagaan-petani` — poktan, gapoktan, KWT, koperasi, penyuluh *(Usaha Tani & Kelembagaan)*
- `pembiayaan-dan-asuransi-pertanian` — KUR, asuransi usaha tani *(Usaha Tani & Kelembagaan)*
- `satuan-luas-lahan` — bata, tumbak, ru, bau, rante, dll. *(Usaha Tani & Kelembagaan)*

Data: **verifikasi & lengkapi** `src/data/satuan.json`.

## riset-data — Riset, statistik, glosarium umum
- `_index`
- `metode-penelitian-pertanian` *(Metode Penelitian)*
- `rancangan-percobaan` — RAL, RAK, faktorial, petak terbagi; denah & ulangan *(Metode Penelitian)*
- `ubinan` — prosedur ubinan, konversi ke t/ha *(Metode Penelitian)*
- `pengamatan-pertumbuhan-tanaman` *(Metode Penelitian)*
- `survei-dan-kuesioner-pertanian` *(Metode Penelitian)*
- `analisis-data-pertanian` — ANOVA, uji lanjut, regresi, perangkat lunak *(Analisis Data)*
- `sumber-data-pertanian` — BPS, Satu Data Kementan, BMKG, BIG, KLHK, FAOSTAT *(Sumber Data)*
- `statistik-pertanian-indonesia` — narasi + panel `statistik` *(Sumber Data)*

Data: `src/data/statistik/*.json` (5–10 dataset resmi terbaru: padi nasional per tahun, padi per
provinsi tahun terakhir, jagung, komoditas perkebunan unggulan, luas lahan baku sawah, kawasan
hutan, dll.). Glosarium umum: `src/data/glosarium/riset-data.json` (≥ 60 istilah lintas bidang).

## kalkulator — lihat `docs/SPEK-KALKULATOR.md`
`src/content/kalkulator/*.html`, `src/assets/js/kalkulator/*`, opsional `src/assets/css/kalkulator.css`.

## aplikasi — lihat `docs/SPEK-APLIKASI.md`
`app/**`, `src/assets/js/aplikasi.js`, opsional `src/assets/css/aplikasi.css`.

## Dikerjakan koordinator (jangan disentuh agen)
`build/**`, `src/assets/css/app.css`, `src/assets/js/app.js`, `src/assets/js/agro.js`,
`src/assets/img/**`, `src/content/_sections.json`, `src/site.json`, `src/content/halaman/*`, `docs/**`, `deploy/**`.
