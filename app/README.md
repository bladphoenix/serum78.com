# Aplikasi pendataan usaha tani Serum78

Aplikasi web untuk mencatat lahan, hasil uji tanah, musim tanam, kegiatan (pemupukan, penyemprotan,
biaya, tenaga kerja), pengamatan hama-penyakit, dan panen — dengan rencana kebutuhan input, analisis
usaha tani otomatis, laporan, ekspor CSV/JSON, panel admin, dan agregat anonim untuk riset. Modul
**pendataan petani** (`/aplikasi/petani`, docs/SPEK-PENDATAAN-PETANI.md) mencatat banyak petani beserta
lahannya dan menandai tiap bidang dengan Klaster A/B/C (potensi tinggi/sedang/rendah).

- **Node.js ≥ 22.13** (produksi: 22.23). **Tanpa dependensi npm** — hanya modul bawaan
  (`node:http`, `node:sqlite`, `node:crypto`, `node:test`, …).
- Basis data SQLite lewat `node:sqlite` (`DatabaseSync`). Modul ini masih berlabel eksperimental,
  jadi jalankan Node dengan `--no-warnings=ExperimentalWarning`.
- Antarmuka berbahasa Indonesia, mobile-first, semua fitur inti berjalan tanpa JavaScript.

## Menjalankan secara lokal

```sh
node build/build.mjs                                     # membuat public/ dan app/views/shell.html
node --no-warnings=ExperimentalWarning app/server.mjs    # http://127.0.0.1:3078/aplikasi/
```

Di luar produksi, server ikut menyajikan `/assets/*`, `/data/*`, dan `/site.webmanifest` dari
`PUBLIC_DIR` sehingga cukup satu proses untuk mencoba. Untuk pratinjau seperti produksi (situs statis
+ aplikasi): `node build/serve.mjs --app=http://127.0.0.1:3078`.

Menguji tanpa menyentuh `public/` atau `storage/` (mis. saat agen lain bekerja paralel):

```sh
node build/build.mjs --out=/tmp/s78/public                # cangkang: /tmp/s78/public/_shell.html
PUBLIC_DIR=/tmp/s78/public SHELL_PATH=/tmp/s78/public/_shell.html DB_PATH=/tmp/s78/dev.db \
  SESSION_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))") \
  PORT=8101 node --no-warnings=ExperimentalWarning app/server.mjs
```

Pertama kali, buat admin: `node --no-warnings=ExperimentalWarning app/cli.mjs buat-admin --email anda@contoh.id --nama "Nama Anda"`.

## Variabel lingkungan

| Variabel | Bawaan | Keterangan |
|---|---|---|
| `PORT` | `3078` | Port HTTP. Server hanya mendengarkan `HOST`. |
| `HOST` | `127.0.0.1` | Jangan diubah di produksi — nginx yang membuka ke internet. |
| `NODE_ENV` | `development` | `production` mematikan penyajian berkas statis dan jejak tumpukan di halaman galat. |
| `DB_PATH` | `storage/serum78.db` | Berkas SQLite. Foldernya dibuat bila belum ada (mode 0700). |
| `SESSION_SECRET` | — | Kunci HMAC (≥ 32 karakter). Bila kosong: dibaca/dibuat `secret.key` (32 byte acak, mode 0600) di folder `DB_PATH`. |
| `BASE_URL` | `https://serum78.com` | Dipakai untuk tautan kanonik dan pemeriksaan header `Origin`. |
| `REGISTRATION_OPEN` | `true` | `false` menutup pendaftaran akun baru. |
| `PUBLIC_DIR` | `public` | Sumber `data/komoditas.json`, `tanah.json`, `pupuk.json`, `kriteria-tanah.json`, `satuan.json`, serta `wilayah.json`, `potensi.json`, `peta-provinsi.json`, `opt.json`, `status-kesuburan-ppt.json` (dimuat ulang otomatis bila berubah; berkas yang belum ada → cadangan: 38 provinsi bawaan, kabupaten isian teks, klaster "–", tanpa peta). |
| `SHELL_PATH` | `app/views/shell.html` | Cangkang HTML situs (dibuat `node build/build.mjs`). Bila tidak ada, dipakai cangkang cadangan minimal. |
| `COOKIE_SECURE` | `auto` | `auto` = flag `Secure` bila `X-Forwarded-Proto: https` dari proksi lokal; `1` = selalu; `0` = tidak pernah. |
| `SERVE_STATIC` | `true` di luar produksi | Sajikan `/assets/*` dan `/data/*` dari `PUBLIC_DIR`. |
| `LOG_REQUESTS` | `true` | Log satu baris per permintaan ke stdout (tanpa query string, sandi, atau token). |

Aplikasi **hanya menulis** ke folder `DB_PATH` (bawaan `storage/`): berkas basis data, `-wal`/`-shm`,
dan `secret.key`.

## Struktur

```
app/
  server.mjs            titik masuk; alur permintaan (sesi → Origin → badan → login → CSRF → rute)
  config.mjs            konfigurasi dari env
  cli.mjs               perintah pengelolaan
  lib/
    db.mjs              koneksi SQLite, migrasi berversi (PRAGMA user_version), pembantu kueri
    html.mjs            templat html`` (escape otomatis, raw()), format tanggal/angka/rupiah
    cangkang.mjs        cangkang situs (token %%TITLE%% %%DESC%% %%PATH%% %%MAIN%%)
    tampilan.mjs        tata letak aplikasi, remah roti, flash, form, tabel
    http.mjs            konteks permintaan, header keamanan, badan form, berkas statis dev
    router.mjs          router kecil (:id hanya angka)
    sesi.mjs            sesi (SHA-256 id di DB), cookie, flash bertanda tangan HMAC
    auth.mjs            scrypt, token acak, pembanding waktu-tetap
    csrf.mjs            token sesi, double-submit tamu, pemeriksaan Origin
    batas-laju.mjs      pembatasan laju berbasis tabel batas_laju
    validasi.mjs        skema validasi server (angka gaya Indonesia, tanggal, enum, luas bersatuan)
    milik.mjs           otorisasi kepemilikan berantai (objek orang lain → 404; petani: admin boleh semua)
    data-situs.mjs      data komoditas/tanah/pupuk/kriteria/satuan/wilayah/potensi/peta/opt/aturan PPT dari PUBLIC_DIR/data
    petani.mjs          pendataan petani: nomor HP, klaster bidang lahan (§4), muat+saring, ringkasan, ekspor, agregat publik
    peta-app.mjs        peta SVG provinsi + titik bidang lahan (tanpa JS/gaya sebaris)
    tafsir-tanah.mjs    tafsir uji tanah (kriteria-tanah.json), segitiga tekstur USDA, saran
    ringkasan.mjs       analisis usaha tani & rencana kebutuhan (fungsi murni)
    grafik.mjs          grafik batang SVG tanpa JavaScript
    csv.mjs             CSV RFC 4180 + BOM, mode Excel Indonesia, pencegahan injeksi rumus
    opsi.mjs, wilayah.mjs  daftar pilihan dan 38 provinsi
  routes/               umum, auth, akun, lahan, uji-tanah, musim, catatan (kegiatan/OPT/panen),
                        laporan, ekspor, admin, petani, api
  test/                 uji node:test (+ fixture data tetap di test/fixture/data)
  views/shell.html      DIHASILKAN build — jangan disunting
src/assets/js/aplikasi.js   GPS, saringan pola tanam + pratinjau kebutuhan, pratinjau panen, konfirmasi,
                            isian bersyarat & penyaring kabupaten (petani), "Pakai lokasi saya", jenis OPT otomatis
src/assets/css/aplikasi.css gaya tambahan aplikasi (termasuk lencana klaster & peta petani)
```

Rumus agronomi diambil dari `src/assets/js/agro.js` dan status kesuburan PPT 1995 dari
`src/assets/js/kesuburan.js` (dipakai juga oleh situs dan kalkulator), jadi saat deploy kedua berkas itu
harus ikut tersalin di samping `app/`.

## Rute

| Rute | Fungsi |
|---|---|
| `GET /aplikasi/` | Tamu: pengantar. Masuk: dasbor (jumlah lahan, luas, musim berjalan, panen terakhir, kegiatan terbaru, tombol cepat, grafik produktivitas SVG). |
| `GET/POST /aplikasi/daftar`, `/aplikasi/masuk`, `POST /aplikasi/keluar` | Akun; `?lanjut=` hanya jalur `/aplikasi/…`. |
| `GET/POST /aplikasi/akun`, `POST /aplikasi/akun/sandi`, `GET/POST /aplikasi/akun/hapus` | Profil, ganti sandi, hapus akun + semua data. |
| `/aplikasi/lahan`, `/lahan/baru`, `/lahan/:id`, `/ubah`, `/hapus` | Lahan (luas bersatuan m²/are/ha/lokal, GPS, tautan peta). |
| `/aplikasi/lahan/:id/uji-tanah/baru`, `/uji-tanah/:id`, `/ubah`, `/hapus` | Uji tanah + tafsir otomatis & saran. |
| `/aplikasi/musim` (`?status=&komoditas=&hal=`), `/musim/baru`, `/lahan/:id/musim/baru`, `/musim/:id`, `/ubah`, `/hapus`, `POST /musim/:id/status` | Musim tanam: rencana kebutuhan, realisasi, analisis usaha tani. |
| `/aplikasi/musim/:id/{kegiatan,opt,panen}/baru`, `/aplikasi/{kegiatan,opt,panen}/:id/{ubah,hapus}` | Catatan musim. |
| `GET /aplikasi/laporan` (`?tahun=`) | Rekap per komoditas & per musim, grafik SVG. |
| `GET /aplikasi/petani` (`?provinsi=&kabupaten=&komoditas=&klaster=A\|B\|C\|tanpa&kepemilikan=&status=&cari=1&hal=`) | Ringkasan (petani, bidang, luas ha, per klaster) + daftar 25/halaman. Pengguna biasa: miliknya; admin: semua + kolom pencatat. |
| `POST /aplikasi/petani/saring` | Menerapkan saringan. Kata **cari nama** disimpan di cookie HttpOnly `s78_cari_petani` (Path `/aplikasi/petani`, 1 jam) — tidak pernah di URL/log; URL hanya membawa `cari=1`. Nilainya `<tanda HMAC terikat sesi>.<kata>`: kata cari akun lain di peramban bersama diabaikan; keluar menghapus cookie ini. |
| `/aplikasi/petani/baru`, `/petani/:id`, `/ubah`, `/hapus` | Petani + bidang lahan pertama (bisa dilewati), detail (klaster + sumber, tabel lahan, peta lokasi kecil), ubah (lahan yang lokasinya sama dengan alamat lama ikut pindah), hapus (lahan ikut terhapus). Nama + nomor HP sama → peringatan lunak (409, simpan lagi untuk lanjut). |
| `/aplikasi/petani/:id/lahan/baru`, `/lahan/:lahan_id/ubah`, `/lahan/:lahan_id/hapus` | Bidang lahan (luas bersatuan, jenis tanaman, kepemilikan, status kepemilikan, lokasi/koordinat, jenis tanah, uji tanah opsional). |
| `GET /aplikasi/petani/ekspor.csv` (`?excel=1` + saringan daftar) | Satu baris per bidang lahan (petani tanpa lahan tetap satu baris bila tidak ada saringan bidang); admin + kolom `pencatat`. Audit `ekspor-petani`. |
| `GET /aplikasi/petani/peta` (`?skala=nasional` + saringan) | Peta SVG provinsi berwarna jumlah petani, titik bidang berkoordinat berwarna klaster, legenda, tabel provinsi × klaster. |
| `GET /aplikasi/ekspor`, `/aplikasi/ekspor/{lahan,uji-tanah,musim,kegiatan,opt,panen}.csv` (`?excel=1`), `/aplikasi/ekspor/semua.json` | Ekspor data milik sendiri. |
| `GET /aplikasi/bantuan` | Panduan dan rumus. |
| `/aplikasi/admin`, `/admin/pengguna` (`?q=&hal=`), `/admin/pengguna/:id`, `POST …/aktif`, `…/peran`, `…/reset-sandi`, `/admin/ekspor`, `/admin/ekspor/<tabel>.csv` | Hanya admin. |
| `GET /api/statistik/ringkas` | JSON publik (CORS `*`, cache 10 menit): `{ diperbarui, total, n_minimum, produktivitas: [{ komoditas, slug, bentuk, provinsi, n, rata_t_ha, median_t_ha }] }`. |
| `GET /api/petani/ringkas` (`?provinsi=<slug>`) | JSON publik (CORS `*`, cache 10 menit): `{ ok, diperbarui, ambang: 3, nasional: { petani, lahan, luas_ha, klaster: { A, B, C, tanpa } }, provinsi: [{ provinsi, nama, … }] }`. Hitungan < 3 → `null`; `luas_ha` null bila petani atau bidang < 3; provinsi (alamat petani) < 3 petani tidak dicantumkan; hanya pencatat aktif; klaster per petani (lahan terluas). Supresi komplementer (`ringkasPublik()` di `lib/petani.mjs`): hitungan 1–2 juga tidak boleh dapat dihitung dari selisih — gabungan provinsi tersembunyi (nasional − Σ provinsi) harus 0 atau ≥ 3 petani/bidang (bila tidak, provinsi tampil terkecil ikut disembunyikan); klaster provinsi null semua bila ada sel 1–2; klaster nasional null semua bila ada sel 1–2 atau selisihnya terhadap provinsi tampil 1–2; bidang & luas nasional null bila ada provinsi tampil berbidang 1–2. Slug tak sah → 400. |
| `GET /api/kesehatan` | `{ ok: true, versi }`. |

Penghapusan selalu lewat halaman konfirmasi (GET) lalu form POST, berfungsi tanpa JavaScript.

## Klaster bidang lahan (pendataan petani)

Tidak disimpan di basis data — dihitung saat ditampilkan/diekspor dari data situs terbaru, dengan prioritas:
(1) **uji tanah** lengkap (KTK, KB, P₂O₅ HCl, K₂O HCl, C-organik) → `statusKesuburan()` PPT 1995 dari
`src/assets/js/kesuburan.js` → A (sangat tinggi/tinggi), B (sedang), C (rendah/sangat rendah);
(2) **klaster provinsi komoditas** dari `/data/potensi.json` bila tanaman utama termasuk `komoditas_situs`
(padi-sawah/padi-gogo → padi, bawang-merah, cabai-merah, cabai-rawit); (3) **kesuburan tanah provinsi**
(tinggi → A, sedang → B, rendah → C); (4) tanpa klaster ("–"). Klaster petani = klaster lahan terluasnya
(seri → yang dicatat lebih dulu). Detail uji tanah juga menampilkan baris **Status kesuburan (PPT 1995)**.

## Rumus analisis usaha tani

- Produktivitas (t/ha) = hasil (kg) ÷ luas panen (m²) × 10. Luas panen = jumlah luas semua catatan
  panen, paling besar sama dengan luas tanam (tanaman yang dipetik berkali-kali di petak yang sama).
- Setara GKG 14% (untuk GKP berkadar air) = bobot × (100 − KA) ÷ 86; ubinan (t/ha) = kg ÷ m² × 10.
- Penerimaan = Σ hasil × harga (catatan berharga); keuntungan = penerimaan − biaya; R/C = penerimaan ÷ biaya;
  BEP harga = biaya ÷ produksi; BEP produksi = biaya ÷ harga rata-rata tertimbang.

## CLI

```sh
node --no-warnings=ExperimentalWarning app/cli.mjs buat-admin --email <e> --nama <n>   # buat admin / naikkan peran
node --no-warnings=ExperimentalWarning app/cli.mjs reset-sandi --email <e>             # sandi acak dicetak sekali
node --no-warnings=ExperimentalWarning app/cli.mjs daftar-pengguna
node --no-warnings=ExperimentalWarning app/cli.mjs cadangkan --ke /var/backups/serum78-$(date +%F).db
node --no-warnings=ExperimentalWarning app/cli.mjs migrasi
```

Perintah memakai `DB_PATH` yang sama dengan server. Keluar dengan kode ≠ 0 bila gagal. Sandi
sementara dari `buat-admin`/`reset-sandi` hanya dicetak sekali; pengguna diminta menggantinya saat masuk.

## Uji

```sh
node --no-warnings=ExperimentalWarning --test app/test/
```

Sejak Node 21 argumen `--test` diperlakukan sebagai pola glob, sehingga folder `app/test/` dijalankan
sebagai modul `app/test/index.js` yang mengimpor semua berkas `*.test.mjs` (tambahkan impor bila
membuat berkas uji baru). Satu berkas saja: `node --no-warnings=ExperimentalWarning --test app/test/idor.test.mjs`.

Setiap berkas menjalankan server pada port acak dengan DB sementara (folder temp) dan data fixture
tetap (`app/test/fixture/data/`), tanpa build dan tanpa menyentuh `public/`/`storage/`. Cakupan:
daftar/masuk/keluar, sandi salah, batas laju (IP+email, IP, daftar, ganti sandi), CSRF hilang/salah,
Origin asing, header keamanan, batas badan 100 KB, IDOR semua objek, validasi field, analisis musim
dengan angka yang diketahui, tafsir uji tanah, ekspor hanya data sendiri, agregat API n ≥ 3 tanpa
identitas, rute admin, hapus akun beserta data turunan, XSS, dan CLI.

`serangan.test.mjs` (tinjauan keamanan independen) menambah: IDOR tiap objek × aksi termasuk HEAD dan
penugasan massal (`pengguna_id`/`lahan_id`/`musim_id`/`peran` di badan form diabaikan), CSRF pada
SETIAP rute POST (token hilang/kosong/acak/milik pengguna lain/milik sesi lama/token tamu), varian
Origin penipu host, XSS di setiap field yang ditampilkan (termasuk `komoditas_label`, catatan, flash,
form 422, panel admin, halaman sandi sementara), injeksi rumus CSV lintas pemisah, open redirect
`?lanjut=`, path traversal penyaji aset dev & ekspor, fiksasi sesi, akun nonaktif, batas laju
terhadap permintaan PARALEL, badan > 100 KB tanpa Content-Length, agregat dengan ≥ 3 kontributor.

`petani.test.mjs` (pendataan petani): normalisasi nomor HP, klaster (uji tanah → A/B/C, klaster provinsi
komoditas, kesuburan provinsi, tanpa data), buat/ubah/hapus petani & lahan, validasi per kolom, peringatan
nama + HP ganda, batas laju, IDOR (GET/HEAD/POST + penugasan massal), admin melihat semua, CSRF/Origin,
ekspor CSV (kolom spesifikasi, netralisasi rumus, hanya milik sendiri, saringan), cari nama lewat POST,
peta SVG tanpa gaya sebaris, XSS, API ringkas (sel < 3 → null, tanpa data pribadi), status kesuburan di uji
tanah, datalist & tautan OPT, tanpa berkas data situs baru, serta migrasi v1 → v2 pada DB lama berisi data
(langsung, lewat CLI, dan server yang dinyalakan pada DB lama).

## Catatan keamanan

- **Templat aman**: semua HTML dibangun dengan `html\`…\`` yang meng-escape setiap interpolasi;
  hanya potongan buatan kode yang dibungkus `raw()`. Cangkang diganti dalam satu lintasan.
- **CSP ketat** (`default-src 'self'`, tanpa skrip/gaya sebaris), `X-Content-Type-Options`,
  `Referrer-Policy`, `X-Frame-Options: SAMEORIGIN`, `Cache-Control: no-store` untuk semua halaman HTML.
- **Sandi**: scrypt N=16384, r=8, p=1, 64 byte, garam 16 byte; `timingSafeEqual`; scrypt tetap
  dijalankan untuk email tak terdaftar agar waktu respons serupa.
- **Sesi**: id 32 byte acak (cookie `s78_sesi`, HttpOnly, SameSite=Lax, Secure di balik HTTPS); DB hanya
  menyimpan SHA-256-nya; 30 hari, diperpanjang paling sering sekali sehari; id baru setiap masuk;
  ganti sandi mengeluarkan sesi di perangkat lain; admin menonaktifkan/mereset → semua sesi dihapus.
- **CSRF**: token per sesi; form tamu memakai cookie `s78_csrf` bertanda tangan HMAC + field
  (double submit); POST dengan `Origin` asing atau `Sec-Fetch-Site: cross-site` ditolak 403.
- **Otorisasi berantai** sampai `pengguna_id`; objek orang lain → 404. UPDATE/DELETE juga memuat
  syarat kepemilikan di klausa WHERE (pertahanan berlapis). Admin hanya lewat `/aplikasi/admin/…`.
- **Batas**: badan ≤ 100 KB, hanya `application/x-www-form-urlencoded`; masuk gagal ≤ 5/15 menit per
  IP+email dan ≤ 30/15 menit per IP; daftar ≤ 5/jam per IP; ganti/konfirmasi sandi ≤ 10/jam per pengguna;
  honeypot `website` pada form daftar. Setiap percobaan dicatat **sebelum** scrypt (pemeriksaan dan
  pencatatan berurutan tanpa `await`), lalu dibatalkan bila sandi benar — kalau dicatat sesudah
  `await`, puluhan permintaan paralel lolos bersamaan sebelum satu pun tercatat.
- **IP klien**: `X-Real-IP` (dan `X-Forwarded-Proto`) hanya dipercaya bila koneksi dari 127.0.0.1/::1.
- **Ekspor CSV** mencegah injeksi rumus spreadsheet: sel teks berawalan `= + - @` (atau tab/CR/LF)
  diberi `'`, begitu pula pemicu rumus yang muncul setelah `,` `;` tab atau baris baru di dalam sel
  — berkas berpemisah `,` yang dibuka di Excel Indonesia dipecah pada `;` sehingga potongan itu
  menjadi sel baru. Penting untuk ekspor admin yang memuat data semua pengguna.
- **Pendataan petani**: hanya pencatat & admin yang dapat membuka data petani (pengguna lain → 404).
  Nama/alamat/HP/email tidak pernah masuk URL, log permintaan, log audit, pesan flash, atau API publik;
  isian teks petani menolak karakter kendali/bidi (`tolakKendali`); nomor HP dinormalkan ke angka diawali 0
  (9–14 digit) dan diekspor sebagai `0812-3456-7890` agar nol di depan tidak hilang di Excel; persetujuan
  petani wajib (`CHECK (persetujuan = 1)`); batas laju 120 petani dan 360 bidang lahan per jam per pengguna.
- **Agregat riset**: hanya musim yang dicentang pemiliknya, pengguna aktif, komoditas dari data situs
  (label bebas "lainnya" tidak pernah ikut), kelompok n ≥ 3 musim **dari ≥ 3 pengguna berbeda**, plus
  supresi komplementer dengan syarat yang sama untuk sisa provinsi yang disembunyikan; tanpa nama,
  email, koordinat, nama lahan, atau id.
- **Admin terakhir**: admin aktif terakhir tidak dapat dinonaktifkan, diturunkan perannya, atau
  menghapus akunnya sendiri (buat admin lain dulu, mis. `cli.mjs buat-admin`).
- Menghapus akun menghapus semua data turunan (ON DELETE CASCADE) serta jejak audit pengguna itu;
  tersisa satu baris audit anonim "hapus-akun".

## Produksi (ringkas)

- nginx: `location = /aplikasi`, `location /aplikasi/`, dan `location /api/` → `proxy_pass
  http://127.0.0.1:3078;` (tanpa URI agar jalur utuh), dengan `proxy_set_header Host $host;`,
  `proxy_set_header X-Real-IP $remote_addr;` — di balik Cloudflare `$remote_addr` harus sudah IP asli
  (`set_real_ip_from` rentang IP Cloudflare + `real_ip_header CF-Connecting-IP;`), kalau tidak semua
  pengguna berbagi IP Cloudflare dan batas laju per IP ikut membatasi mereka bersama — dan
  `proxy_set_header X-Forwarded-Proto https;` (lalu lintas publik selalu HTTPS di Cloudflare).
  `client_max_body_size 128k;` (aplikasi sendiri menolak > 100 KB dengan 413). `/assets/` dan `/data/`
  disajikan nginx dari `public/`. Alihkan `www.` ke domain utama (pemeriksaan `Origin` memakai host
  permintaan atau `BASE_URL`).
- systemd: `ExecStart=/usr/bin/node --no-warnings=ExperimentalWarning app/server.mjs`,
  `Environment=NODE_ENV=production COOKIE_SECURE=1`, `WorkingDirectory=/var/www/serum78.com`, pengguna
  khusus yang hanya bisa menulis `storage/` (`ReadWritePaths=`), `Restart=on-failure`. Server menutup
  koneksi dan basis data dengan rapi saat SIGTERM.
- Yang harus ikut di server: `app/`, `src/assets/js/agro.js` dan `src/assets/js/kesuburan.js` (diimpor
  saat berjalan), `package.json` (versi), `public/` hasil build, dan `app/views/shell.html` hasil
  `node build/build.mjs`.
- Basis data lama otomatis dimigrasikan ke skema v2 (tabel `petani`, `petani_lahan`) saat server mulai;
  migrasi hanya menambah tabel. Cadangkan dulu, lalu boleh juga `app/cli.mjs migrasi`.

## Cadangan

- Harian: `app/cli.mjs cadangkan --ke /var/backups/serum78/serum78-$(date +%F).db` (memakai
  `VACUUM INTO`, aman saat server berjalan; berkas tujuan tidak boleh sudah ada). Simpan beberapa
  generasi dan salin ke luar server; berkas berisi data pribadi (email, nama, telepon, lokasi lahan).
- Pemulihan: hentikan server, salin cadangan menjadi `DB_PATH` (hapus `-wal`/`-shm` lama), jalankan
  `app/cli.mjs migrasi`, lalu nyalakan kembali.
- Cadangkan juga `storage/secret.key` (bila tidak memakai `SESSION_SECRET`); tanpa berkas itu semua
  sesi aktif dan flash lama menjadi tidak sah (pengguna cukup masuk ulang).
