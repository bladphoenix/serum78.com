// Cangkang HTML situs (app/views/shell.html, dihasilkan `node build/build.mjs`).
// Token %%TITLE%% %%DESC%% %%PATH%% (di-escape) dan %%MAIN%% (HTML hasil render) diganti
// dalam SATU lintasan sehingga isi yang disisipkan tidak pernah dipindai ulang.
import fs from 'node:fs';
import { esc } from './html.mjs';

function cadangan(baseUrl) {
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>%%TITLE%% — Serum78</title>
<meta name="description" content="%%DESC%%">
<meta name="robots" content="noindex, follow">
<link rel="canonical" href="${esc(baseUrl)}%%PATH%%">
<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/css/app.css">
<link rel="stylesheet" href="/assets/css/aplikasi.css">
<script type="module" src="/assets/js/app.js"></script>
<script type="module" src="/assets/js/aplikasi.js"></script>
</head>
<body>
<a class="skip-link" href="#konten">Langsung ke konten</a>
<header class="site-header"><div class="wrap bar"><a class="brand" href="/"><span>Serum78</span></a></div></header>
<main id="konten">
%%MAIN%%
</main>
<footer class="site-footer"><div class="wrap"><p class="small muted">Serum78 — ensiklopedia &amp; aplikasi pendataan pertanian Indonesia.</p></div></footer>
</body>
</html>
`;
}

export class Cangkang {
  constructor(jalur, baseUrl = 'https://serum78.com') {
    this.jalur = jalur;
    this.baseUrl = baseUrl;
    this.isi = null;
    this.mtime = null;
    this.dicek = 0;
    this.memakaiCadangan = false;
  }

  /** Baca ulang bila berkas berubah (diperiksa paling sering tiap 2 detik). */
  ambil() {
    const kini = Date.now();
    if (this.isi && kini - this.dicek < 2000) return this.isi;
    this.dicek = kini;
    try {
      const st = fs.statSync(this.jalur);
      if (this.mtime !== st.mtimeMs || !this.isi || this.memakaiCadangan) {
        const teks = fs.readFileSync(this.jalur, 'utf8');
        if (!teks.includes('%%MAIN%%')) throw new Error('token %%MAIN%% tidak ada');
        this.isi = teks;
        this.mtime = st.mtimeMs;
        this.memakaiCadangan = false;
      }
    } catch (e) {
      if (!this.memakaiCadangan) {
        if (e.code !== 'ENOENT') console.warn(`[cangkang] ${this.jalur}: ${e.message} — memakai cangkang cadangan`);
        this.isi = cadangan(this.baseUrl);
        this.memakaiCadangan = true;
        this.mtime = null;
      }
    }
    return this.isi;
  }

  render({ judul, deskripsi, jalur, isi }) {
    const nilai = {
      TITLE: esc(judul || 'Aplikasi Pendataan'),
      DESC: esc(deskripsi || 'Aplikasi pendataan usaha tani Serum78: lahan, uji tanah, musim tanam, pupuk, panen, dan analisis usaha tani.'),
      PATH: esc(jalur || '/aplikasi/'),
      MAIN: String(isi ?? '')
    };
    return this.ambil().replace(/%%(TITLE|DESC|PATH|MAIN)%%/g, (_, k) => nilai[k]);
  }
}
