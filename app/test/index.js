// Titik masuk `node --test app/test/`.
// Sejak Node 21, argumen `--test` diperlakukan sebagai pola glob; folder `app/test/` cocok dengan
// dirinya sendiri lalu dijalankan sebagai modul — Node kemudian memuat berkas index.js ini.
// Semua berkas uji diimpor statis (dievaluasi bersamaan sebelum uji mulai) dan dijalankan dalam
// satu proses; berkas yang menyalakan server membungkus ujinya dalam describe() sehingga hook
// before/after tetap terbatas pada berkasnya (masing-masing memakai server & DB sementara sendiri).
// Menjalankan satu berkas saja: node --no-warnings=ExperimentalWarning --test app/test/auth.test.mjs
// Saat menambah berkas *.test.mjs baru, tambahkan juga impornya di bawah.
import './unit.test.mjs';
import './auth.test.mjs';
import './keamanan.test.mjs';
import './idor.test.mjs';
import './data.test.mjs';
import './admin.test.mjs';
import './serangan.test.mjs';
import './petani.test.mjs';
