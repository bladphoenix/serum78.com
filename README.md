# Serum78 — Ensiklopedia & Aplikasi Pertanian Indonesia

Situs **serum78.com**: ensiklopedia pertanian, perkebunan, dan kehutanan (tanah, unsur hara, pupuk,
budidaya per m², hama-penyakit, panen), kalkulator, pusat data riset (CSV/Excel/JSON + API), dan
aplikasi pendataan usaha tani.

Modul besar (spesifikasi di `docs/`):
- **Hama, penyakit & gulma (OPT)** — `/opt/`: satu berkas per OPT di `src/data/opt/<slug>.json` (224 OPT untuk 76 tanaman),
  halaman per OPT, per kategori, dan per tanaman; tabel OPT otomatis di halaman budidaya. `build/lib/opt.mjs`, `docs/SPEK-OPT.md`.
- **Peta potensi lahan & hasil pertanian** — `/peta-potensi/`: Klaster A/B/C per provinsi untuk padi, bawang merah, cabai besar,
  cabai rawit (produktivitas, kesuburan tanah, skala produksi; Jenks), peta kesuburan tanah, 38 halaman provinsi, uji kepekaan
  ("dekat batas") dan penanda mutu data ("× nasional"). Bobot & ambang di `src/data/potensi/_konfigurasi.json`.
  `build/lib/peta.mjs`, `docs/SPEK-PETA-POTENSI.md`.
- **Pendataan petani** — `/aplikasi/petani`: petani + bidang lahan (kepemilikan & status kepemilikan), klaster A/B/C per bidang
  (uji tanah PPT 1995 → klaster provinsi komoditas → kesuburan provinsi), peta, ekspor CSV, API agregat `/api/petani/ringkas`
  (sel < 3 & angka pelengkap disembunyikan). `app/routes/petani.mjs`, `docs/SPEK-PENDATAAN-PETANI.md`.
- **Kalkulator baru**: status kesuburan tanah (PPT 1995, `src/assets/js/kesuburan.js` dipakai bersama aplikasi) dan intensitas
  serangan OPT.

> Situs lama (landing page skincare Serum78) diarsipkan di `_arsip/landing-skincare-2026/` dan
> tetap ada di riwayat git.

## Struktur

```
src/content/<bagian>/<slug>.html   artikel (meta JSON + HTML) → /<bagian>/<slug>/
src/content/_sections.json         daftar bab & grup
src/data/                          data terstruktur (komoditas, pupuk, tanah, hara, pohon, statistik, glosarium, kriteria, satuan)
src/assets/                        CSS, JS (agro.js = rumus bersama, kalkulator/, aplikasi.js), ikon
build/                             generator situs statis tanpa dependensi (build.mjs, serve.mjs, lib/)
public/                            HASIL BUILD — jangan disunting (root nginx)
app/                               aplikasi pendataan Node (node:sqlite), lihat app/README.md
deploy/                            nginx, systemd, skrip deploy
docs/                              panduan konten, skema data, rencana halaman, spesifikasi
storage/                           basis data SQLite (hanya di server/lokal, tidak dideploy)
```

## Kerja harian

```powershell
node build/build.mjs                 # bangun public/ + app/views/shell.html
node build/build.mjs --check         # validasi saja (galat konten, data, tautan)
node build/serve.mjs                 # pratinjau http://127.0.0.1:8078/
node --no-warnings=ExperimentalWarning app/server.mjs     # aplikasi di http://127.0.0.1:3078/aplikasi/
node build/serve.mjs --app=http://127.0.0.1:3078          # pratinjau situs + aplikasi sekaligus
node --no-warnings=ExperimentalWarning --test app/test/   # uji aplikasi
node --test build/test/              # uji modul build (OPT, peta potensi)
node --test src/assets/js/kalkulator/test/                # uji kalkulator & kesuburan.js
```

Butuh Node ≥ 22.13 (server memakai Node 22). Tidak ada `npm install`.

### Menambah atau mengubah konten
Baca `docs/PANDUAN-KONTEN.md` (format, komponen, panel data), `docs/SKEMA-DATA.md` (data), dan
`docs/RENCANA-HALAMAN.md` (slug resmi). Angka budidaya ditulis sekali di `src/data/…`; panel
"Dalam 1 m² lahan", kalkulator, dan unduhan data otomatis memakainya.

## Deploy

```powershell
powershell -ExecutionPolicy Bypass -File deploy\deploy.ps1
```
Build → uji (aplikasi, kalkulator, modul build) → `tar.gz` → `scp` ke `root@145.79.15.238` → `deploy/remote-deploy.sh`
(cadangkan versi lama ke `/root/_backup-serum78-<waktu>/` dan basis data ke `storage/cadangan/pra-deploy-<waktu>.db` —
rilis baru bisa menjalankan migrasi skema saat aplikasi mulai —, tukar `public app src build docs deploy`, pasang
`serum78-app.service` dan konfigurasi nginx dengan pengecekan `nginx -t`, cek kesehatan).

### Di server
- Root nginx: `/var/www/serum78.com/public` — konfigurasi `/etc/nginx/sites-available/serum78.com.conf`.
- Aplikasi: `systemctl status serum78-app`, log `journalctl -u serum78-app -f`, port `127.0.0.1:3078`,
  berjalan sebagai user `serum78`, hanya boleh menulis `/var/www/serum78.com/storage/`.
- Basis data: `/var/www/serum78.com/storage/serum78.db`; cadangan harian 02.30 WIB ke
  `storage/cadangan/` (14 hari, `/etc/cron.d/serum78-cadangan`).
- Admin aplikasi: `runuser -u serum78 -- node --no-warnings=ExperimentalWarning /var/www/serum78.com/app/cli.mjs buat-admin --email <email> --nama "<nama>"`.
- HTTPS diakhiri Cloudflare (mode Flexible): origin hanya `listen 80`; jangan tambahkan redirect http→https di origin.
