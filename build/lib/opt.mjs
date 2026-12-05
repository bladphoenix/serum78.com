// Modul OPT — organisme pengganggu tanaman (hama, penyakit, gulma) untuk semua tanaman di situs.
// Spesifikasi: docs/SPEK-OPT.md §1–§6. Fungsi ekspor utama dipanggil oleh build/build.mjs dengan urutan:
//   loadOpt → optDatasets → optUrls → optAfterArticle (tiap artikel) → renderOpt → optSitemapHtml.
// Panel konten "opt" dan "opt-indeks" didaftarkan lewat registerPanel() saat modul dimuat.
// Semua teks dari data lolos esc(); penanda _nama ilmiah_ diubah menjadi <em> SESUDAH escape (miring()).
import fs from 'node:fs';
import path from 'node:path';
import { esc, readJSON, listFiles, rel, isTempName, fmtDate } from './util.mjs';
import { renderDocument, breadcrumbHtml, breadcrumbLd, icon, iconBox } from './layout.mjs';
import { registerPanel } from './panels.mjs';

// ---------------------------------------------------------------- kosakata
export const KATEGORI = ['hama', 'penyakit', 'gulma'];

const INFO_KATEGORI = {
  hama: {
    label: 'Hama', judul: 'Hama tanaman', ikon: 'hama', lencana: 'badge-brown',
    deskripsi: 'Serangga, tungau, keong, tikus, burung, dan hewan lain yang merusak tanaman: gejala serangan, siklus hidup, ambang pengendalian, dan cara mengendalikannya secara terpadu.'
  },
  penyakit: {
    label: 'Penyakit', judul: 'Penyakit tanaman', ikon: 'riset', lencana: 'badge-blue',
    deskripsi: 'Penyakit tanaman akibat jamur, oomisetes, bakteri, virus, fitoplasma, dan nematoda: gejala, cara penularan, kondisi pemicu, dan pengendalian terpadunya.'
  },
  gulma: {
    label: 'Gulma', judul: 'Gulma', ikon: 'daun', lencana: 'badge-green',
    deskripsi: 'Gulma rumput, teki, daun lebar, pakis, dan gulma air yang bersaing dengan tanaman budidaya: ciri pengenal, dampak, dan cara pengendaliannya.'
  }
};

// [id, label, keterangan singkat untuk halaman daftar per kategori]
const GOLONGAN = {
  hama: [
    ['serangga', 'Serangga', 'Hewan berkaki enam: wereng, ulat (larva ngengat dan kupu-kupu), kutu, kumbang, lalat buah, thrips, dan lainnya.'],
    ['tungau', 'Tungau', 'Kerabat laba-laba berukuran sangat kecil (berkaki delapan) yang mengisap cairan sel daun dan buah.'],
    ['moluska', 'Moluska', 'Keong dan siput, misalnya keong mas di sawah dan bekicot di kebun.'],
    ['tikus', 'Tikus', 'Hewan pengerat yang merusak tanaman sejak di persemaian sampai hasil panen di gudang.'],
    ['burung', 'Burung', 'Burung pemakan bulir, biji, dan buah.'],
    ['mamalia-lain', 'Mamalia lain', 'Babi hutan, monyet, tupai, landak, dan mamalia lain.'],
    ['lainnya', 'Lainnya', 'Hewan pengganggu dari golongan lain.']
  ],
  penyakit: [
    ['jamur', 'Jamur', 'Cendawan, penyebab penyakit tanaman yang paling banyak; menyebar lewat spora yang terbawa angin, air, benih, dan tanah.'],
    ['oomisetes', 'Oomisetes', 'Organisme mirip jamur yang berkembang pesat pada kondisi basah, misalnya _Phytophthora_ dan _Pythium_.'],
    ['bakteri', 'Bakteri', 'Mikroorganisme bersel satu yang masuk lewat luka atau lubang alami dan menyebar lewat air, alat, serta bahan tanam.'],
    ['virus', 'Virus', 'Patogen yang hanya berbiak di sel hidup; umumnya ditularkan serangga vektor (kutu daun, kutu kebul, wereng, thrips) atau bahan tanam yang terinfeksi.'],
    ['fitoplasma', 'Fitoplasma', 'Bakteri tanpa dinding sel yang hidup di pembuluh tapis (floem) dan ditularkan serangga pengisap seperti wereng daun.'],
    ['nematoda', 'Nematoda', 'Cacing mikroskopis di tanah yang merusak akar dan umbi.'],
    ['alga', 'Alga', 'Ganggang yang hidup sebagai parasit pada daun, batang, atau buah.'],
    ['tumbuhan-parasit', 'Tumbuhan parasit', 'Tumbuhan yang menempel dan mengisap air serta hara dari tanaman inangnya.'],
    ['lainnya', 'Lainnya', 'Penyebab penyakit dari golongan lain.']
  ],
  gulma: [
    ['rumput', 'Rumput', 'Gulma berdaun sempit dari suku Poaceae; batangnya bulat dan beruas, misalnya alang-alang.'],
    ['teki', 'Teki', 'Gulma suku Cyperaceae; batangnya umumnya segitiga dan tidak beruas, misalnya rumput teki.'],
    ['daun-lebar', 'Daun lebar', 'Gulma berdaun lebar dari berbagai suku, misalnya bayam duri dan babadotan.'],
    ['pakis', 'Pakis', 'Tumbuhan paku-pakuan yang berkembang biak dengan spora.'],
    ['gulma-air', 'Gulma air', 'Gulma yang tumbuh di perairan, sawah tergenang, dan saluran irigasi, misalnya eceng gondok.'],
    ['parasit', 'Gulma parasit', 'Tumbuhan parasit yang tumbuh menumpang pada tanaman budidaya.']
  ]
};
const GOLONGAN_ID = Object.fromEntries(KATEGORI.map((k) => [k, GOLONGAN[k].map((g) => g[0])]));

// [id, label pendek, label panjang]
const KELOMPOK = [
  ['pangan', 'Pangan', 'Tanaman pangan'],
  ['hortikultura', 'Hortikultura', 'Hortikultura'],
  ['perkebunan', 'Perkebunan', 'Tanaman perkebunan'],
  ['kehutanan', 'Kehutanan', 'Pohon kehutanan'],
  ['lainnya', 'Lainnya', 'Tanaman lainnya']
];
const KELOMPOK_ID = KELOMPOK.map((k) => k[0]);

const NAMA_BAGIAN = 'Hama, Penyakit & Gulma';
const URL_PHT = '/budidaya/pengendalian-hama-terpadu/';
const URL_PESTISIDA = '/budidaya/pestisida-aman/';
const URL_KALKULATOR = '/kalkulator/intensitas-serangan/';
const ARTIKEL_KATEGORI = { penyakit: '/budidaya/penyakit-tanaman/', gulma: '/budidaya/gulma-dan-pengendaliannya/' };
const KALIMAT_LABEL = 'Selalu baca label, pakai alat pelindung diri, dan patuhi batas waktu sebelum panen.';
const BATAS_PANEL = 12;
// Nama artikel src/content/opt/<nama>.html yang bentrok dengan URL bangkitan.
const SLUG_DICADANGKAN = ['hama', 'penyakit', 'gulma', 'tanaman'];

// ---------------------------------------------------------------- validasi: aturan
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TANGGAL_RE = /^\d{4}-\d{2}-\d{2}$/;
const URL_INTERNAL_RE = /^\/(?:[a-z0-9-]+\/)*(?:#[a-z0-9-]+)?$/;
// Tag HTML: "<" langsung diikuti huruf, "/huruf", "!" atau "?" — sama dengan awal tag menurut pengurai HTML,
// jadi "<svg/onload=…>", "<img/src=…>", dan tag tanpa ">" ikut tertangkap. "< 40 HST", "<5 ekor", "<= 3" bukan tag.
const TAG_RE = /<(?:\/?[a-z]|[!?])/i;
const KOLOM_DIKENAL = new Set([
  'slug', 'nama', 'nama_lain', 'nama_ilmiah', 'penulis_takson', 'kategori', 'golongan', 'taksonomi', 'tanaman_inang', 'inang_lain',
  'bagian_diserang', 'fase_rentan', 'ringkas', 'gejala', 'ciri', 'dampak', 'tanda', 'bioekologi', 'faktor_pemicu', 'ambang',
  'pengendalian', 'vektor', 'musuh_alami', 'status', 'sebaran', 'terkait', 'halaman_terkait', 'catatan', 'sumber', 'diperbarui'
]);
const KOLOM_TEKS = ['slug', 'nama', 'nama_ilmiah', 'penulis_takson', 'kategori', 'golongan', 'taksonomi', 'inang_lain', 'fase_rentan', 'ringkas', 'dampak', 'tanda', 'bioekologi', 'vektor', 'sebaran', 'catatan', 'diperbarui'];
const KOLOM_DAFTAR = ['nama_lain', 'tanaman_inang', 'bagian_diserang', 'gejala', 'ciri', 'faktor_pemicu', 'musuh_alami', 'status', 'terkait', 'halaman_terkait', 'sumber'];
const KOLOM_PENGENDALIAN = ['pencegahan', 'hayati', 'mekanis_fisik', 'kimia'];
const KOLOM_SUMBER = ['judul', 'penerbit', 'tahun', 'url', 'catatan'];
// Bahan aktif yang tidak boleh dianjurkan sama sekali (SPEK-OPT §1 aturan isi 4; POP Konvensi Stockholm) → galat.
const BAHAN_TERLARANG = [
  ['endosulfan', /endosulfan/i], ['DDT', /\bddt\b|diklorodifeniltrikloroetana|dichlorodiphenyltrichloroethane/i],
  ['aldrin', /\baldrin\b/i], ['dieldrin', /dieldrin/i], ['endrin', /\bendrin\b/i], ['klordan', /klordan|chlordane/i],
  ['heptaklor', /heptaklor|heptachlor/i], ['mireks', /mireks|mirex/i], ['toksafen', /toksafen|toxaphene/i]
];
// Dosis tidak boleh ditulis — arahkan ke label (heuristik, hanya peringatan).
const DOSIS_RE = /\d+(?:[.,]\d+)?\s*(?:ml|cc|g|gr|gram|kg|l|lt|liter|ppm)\s*(?:\/|per\s+)\s*(?:l|lt|liter|ha|hektare|hektar|tangki|tank|m2|m²|pohon|tanaman)(?![a-z])/i;

// ---------------------------------------------------------------- teks
const RE_MIRING = /(^|[^\p{L}\p{N}_])_(?=\S)([^_\n]*?\S)_(?=$|[^\p{L}\p{N}_])/gu;

/** Escape teks lalu ubah _nama ilmiah_ menjadi <em>…</em> (sesudah escape, jadi tetap aman). */
export function miring(teks) {
  return esc(teks).replace(RE_MIRING, '$1<em>$2</em>');
}

/** Teks polos tanpa penanda _miring_ (untuk <title>, JSON-LD, indeks pencarian, JSON, CSV). */
export function polos(teks) {
  return String(teks ?? '').replace(RE_MIRING, '$1$2');
}

// Bagian nama ilmiah yang tidak dimiringkan: singkatan peringkat (spp., pv., f. sp., …), isi kurung, kata sambung.
// Peka huruf besar-kecil: "f." (forma) tidak sama dengan singkatan genus "F." (mis. "F. oxysporum").
const PEMISAH_ILMIAH = /(\([^)]*\)|(?<=\s|^)(?:spp|sp|subsp|ssp|var|pv|cv|f\.\s?sp|f|cf|aff|nr|s\.\s?l|s\.\s?str|s\.\s?s)\.(?=\s|$|,)|(?<=\s)(?:dan|atau|and|or|&|kompleks|complex|group|grup)(?=\s|$)|[,;/])/gu;

// Di dalam kurung hanya singkatan binomial yang dimiringkan, mis. "(C. scovillei, C. truncatum)" atau "(syn. P. grisea)";
// nama virus, singkatan "(PepYLCV)", dan penulis "(E.F. Sm.)" tetap tegak.
const RE_BINOMIAL_SINGKAT = /\b[A-Z]\.\s?[a-z][a-z-]+/g;

function kurungHtml(t) {
  let out = '';
  let akhir = 0;
  for (const m of t.matchAll(RE_BINOMIAL_SINGKAT)) {
    out += `${esc(t.slice(akhir, m.index))}<em>${esc(m[0])}</em>`;
    akhir = m.index + m[0].length;
  }
  return out + esc(t.slice(akhir));
}

/** Nama ilmiah → HTML miring. Bila data sudah memakai _…_, ikuti penanda itu; bila tidak, miringkan otomatis. */
export function namaIlmiahHtml(nama) {
  const s = String(nama ?? '').trim();
  if (!s) return '';
  if (s.includes('_')) return miring(s);
  const bagian = (t) => {
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(t);
    return m[2] ? `${m[1]}<em>${esc(m[2])}</em>${m[3]}` : esc(t);
  };
  let out = '';
  let akhir = 0;
  for (const m of s.matchAll(PEMISAH_ILMIAH)) {
    out += bagian(s.slice(akhir, m.index)) + (m[0].startsWith('(') ? kurungHtml(m[0]) : esc(m[0]));
    akhir = m.index + m[0].length;
  }
  return out + bagian(s.slice(akhir));
}

/** Nama OPT sebagai HTML (penanda _…_ di kolom nama dirender miring, sama seperti kolom teks lain). */
function namaHtml(o) {
  return o._namaHtml ?? esc(o.nama);
}

function paragrafHtml(teks) {
  return String(teks ?? '').split(/\n+/).map((x) => x.trim()).filter(Boolean).map((x) => `<p>${miring(x)}</p>`).join('');
}

function daftarHtml(items) {
  return items && items.length ? `<ul>${items.map((x) => `<li>${miring(x)}</li>`).join('')}</ul>` : '';
}

/** "Padi sawah" → "padi sawah" (singkatan seperti "NPK" dibiarkan). */
function namaKecil(n) {
  const s = String(n || '');
  return /^\p{Lu}\p{Ll}/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
}

/** ["a","b","c"] → "a, b, dan c". */
function gabungKata(arr) {
  if (arr.length <= 1) return arr.join('');
  if (arr.length === 2) return `${arr[0]} dan ${arr[1]}`;
  return `${arr.slice(0, -1).join(', ')}, dan ${arr[arr.length - 1]}`;
}

const urutNama = (a, b) => a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' }) || a.slug.localeCompare(b.slug);

function infoGolongan(kategori, id) {
  const g = (GOLONGAN[kategori] || []).find((x) => x[0] === id);
  if (g) return g;
  const label = String(id || 'lainnya').replace(/-/g, ' ');
  return [id, label.charAt(0).toUpperCase() + label.slice(1), ''];
}

function infoKelompok(id) {
  return KELOMPOK.find((k) => k[0] === id) || KELOMPOK[KELOMPOK.length - 1];
}

export function hitungKategori(list) {
  const h = { hama: 0, penyakit: 0, gulma: 0 };
  for (const o of list) h[o.kategori] = (h[o.kategori] || 0) + 1;
  return h;
}

/** { hama: 12, penyakit: 9, gulma: 0 } → "12 hama dan 9 penyakit". */
function ringkasHitung(h) {
  return gabungKata(KATEGORI.filter((k) => h[k]).map((k) => `${h[k]} ${k}`)) || 'belum ada OPT';
}

function ringkasHitungPendek(h) {
  return KATEGORI.filter((k) => h[k]).map((k) => `${h[k]} ${k}`).join(' · ') || 'belum ada OPT';
}

function tanggalTerbaru(list, cadangan) {
  return list.map((o) => o.diperbarui).filter((d) => TANGGAL_RE.test(d || '')).sort().pop() || cadangan;
}

// ---------------------------------------------------------------- validasi & normalisasi
const teks = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const daftarTeks = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).map(teks).filter(Boolean);
// Kunci dari data (slug tanaman/OPT) dicari sebagai milik objek sendiri: "constructor" atau "__proto__"
// tidak boleh terbaca dari Object.prototype (dulu membuat build mogok dengan TypeError).
const punya = (obj, k) => !!obj && Object.hasOwn(obj, k);

/** "2026-11-19" → true; "2026-02-30" atau "19-11-2026" → false (harus tanggal kalender sungguhan). */
function tanggalSah(s) {
  if (typeof s !== 'string' || !TANGGAL_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function kosong(v) {
  if (v === undefined || v === null) return true;
  if (typeof v === 'string') return !v.trim();
  if (Array.isArray(v)) return v.every((x) => x === null || x === undefined || (typeof x === 'string' && !x.trim()));
  if (typeof v === 'object') return Object.keys(v).length === 0;
  return false;
}

/** Panggil fn(jalur, teks) untuk setiap teks di dalam objek (kecuali kolom url). */
function jelajahTeks(v, jalur, fn) {
  if (typeof v === 'string') fn(jalur, v);
  else if (Array.isArray(v)) v.forEach((x, i) => jelajahTeks(x, `${jalur}[${i}]`, fn));
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) if (k !== 'url' && !k.startsWith('_')) jelajahTeks(x, jalur ? `${jalur}.${k}` : k, fn);
  }
}

/**
 * Periksa satu berkas OPT. tanaman = { slug: infoTanaman } dari komoditas & pohon.
 * → { galat: [], peringatan: [], opt } ; opt = objek ternormalisasi, atau null bila tidak bisa dirender
 *   (nama berkas tidak sah, nama kosong, atau kategori tidak dikenal).
 */
export function periksaOpt(raw, base, file, tanaman) {
  const galat = [];
  const peringatan = [];
  const g = (m) => galat.push(`${file}: ${m}`);
  const p = (m) => peringatan.push(`${file}: ${m}`);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    g('isi berkas harus berupa objek JSON { … }');
    return { galat, peringatan, opt: null };
  }
  const slugSah = SLUG_RE.test(base);
  if (!slugSah) g(`nama berkas "${base}" harus huruf kecil, angka, dan tanda hubung (mis. wereng-batang-cokelat.json)`);
  if (kosong(raw.slug)) g('kolom wajib "slug" kosong/tidak ada');
  else if (raw.slug !== base) g(`"slug" (${raw.slug}) harus sama dengan nama berkas (${base})`);

  for (const k of Object.keys(raw)) {
    if (!k.startsWith('_') && !KOLOM_DIKENAL.has(k)) p(`kolom "${k}" tidak dikenal (diabaikan) — periksa ejaan, lihat docs/SPEK-OPT.md §1`);
  }
  for (const k of KOLOM_TEKS) {
    if (raw[k] !== undefined && raw[k] !== null && typeof raw[k] !== 'string') g(`"${k}" harus berupa teks`);
  }
  for (const k of KOLOM_DAFTAR) {
    if (raw[k] === undefined || raw[k] === null) continue;
    if (!Array.isArray(raw[k])) g(`"${k}" harus berupa array`);
    else if (k !== 'sumber' && raw[k].some((x) => typeof x !== 'string')) g(`"${k}" harus berisi teks saja`);
  }

  const kategori = typeof raw.kategori === 'string' ? raw.kategori : '';
  const katSah = KATEGORI.includes(kategori);
  for (const k of ['nama', 'nama_ilmiah', 'kategori', 'golongan', 'taksonomi', 'tanaman_inang', 'ringkas', 'bioekologi', 'pengendalian', 'sumber', 'diperbarui']) {
    if (kosong(raw[k])) g(`kolom wajib "${k}" kosong/tidak ada`);
  }
  if (kategori === 'gulma') {
    if (kosong(raw.ciri)) g('kolom wajib "ciri" (untuk gulma) kosong/tidak ada');
  } else if (katSah) {
    if (kosong(raw.gejala)) g(`kolom wajib "gejala" (untuk ${kategori}) kosong/tidak ada`);
    if (kosong(raw.bagian_diserang)) g(`kolom wajib "bagian_diserang" (untuk ${kategori}) kosong/tidak ada`);
  }
  if (kategori && !katSah) g(`kategori "${kategori}" tidak dikenal (${KATEGORI.join(' | ')})`);
  if (katSah && typeof raw.golongan === 'string' && raw.golongan && !GOLONGAN_ID[kategori].includes(raw.golongan)) {
    g(`golongan "${raw.golongan}" tidak dikenal untuk ${kategori} (${GOLONGAN_ID[kategori].join(' | ')})`);
  }

  // Tanaman inang
  const inang = [];
  for (const t of daftarTeks(raw.tanaman_inang)) {
    if (!punya(tanaman, t)) g(`tanaman_inang "${t}" tidak ada di src/data/komoditas/ maupun src/data/pohon/`);
    else if (inang.includes(t)) p(`tanaman_inang "${t}" ditulis lebih dari sekali`);
    else inang.push(t);
  }

  // Sumber
  const sumber = [];
  if (Array.isArray(raw.sumber)) {
    raw.sumber.forEach((s, i) => {
      const sah = s && typeof s === 'object' && !Array.isArray(s);
      if (!sah || kosong(s.judul) || typeof s.judul !== 'string') { g(`sumber[${i}] wajib punya "judul"`); return; }
      if (s.url && (typeof s.url !== 'string' || !/^https?:\/\//.test(s.url))) { g(`sumber[${i}].url harus diawali http(s)://`); return; }
      // Kunci lain (mis. "publisher"/"year" dari format meta artikel) dulu terbuang diam-diam.
      for (const k of Object.keys(s)) if (!k.startsWith('_') && !KOLOM_SUMBER.includes(k)) p(`kolom "sumber[${i}].${k}" tidak dikenal (diabaikan) — pakai ${KOLOM_SUMBER.join(', ')}`);
      for (const k of ['penerbit', 'tahun', 'catatan']) {
        if (s[k] !== undefined && s[k] !== null && typeof s[k] !== 'string' && typeof s[k] !== 'number') g(`"sumber[${i}].${k}" harus berupa teks`);
      }
      sumber.push({ judul: s.judul.trim(), penerbit: teks(s.penerbit), tahun: teks(s.tahun), url: teks(s.url), catatan: teks(s.catatan) });
    });
  }

  // Ringkas
  if (typeof raw.ringkas === 'string') {
    const n = [...raw.ringkas.trim()].length;
    if (n > 260) g(`"ringkas" terlalu panjang (${n} > 260 karakter)`);
    else if (n > 220) p(`"ringkas" sebaiknya ≤ 220 karakter (sekarang ${n})`);
  }

  // Tanggal (harus tanggal kalender sungguhan: "2026-02-30" ditolak, karena masuk ke sitemap & JSON-LD)
  const diperbarui = teks(raw.diperbarui);
  if (diperbarui && !tanggalSah(diperbarui)) g('"diperbarui" harus tanggal dengan format YYYY-MM-DD');

  // Ambang
  let ambang = null;
  if (raw.ambang !== undefined && raw.ambang !== null) {
    if (typeof raw.ambang !== 'object' || Array.isArray(raw.ambang)) g('"ambang" harus objek { teks, sumber } atau null');
    else {
      // Bukan teks (mis. sumber berupa objek) dulu terbuang diam-diam → halaman tampil tanpa sumber ambang.
      for (const k of ['teks', 'sumber']) {
        if (raw.ambang[k] !== undefined && raw.ambang[k] !== null && typeof raw.ambang[k] !== 'string') g(`"ambang.${k}" harus berupa teks`);
      }
      if (kosong(raw.ambang.teks)) g('"ambang.teks" kosong — isi teksnya atau tulis "ambang": null');
      if (kosong(raw.ambang.sumber)) p('"ambang" tanpa "sumber" — ambang hanya ditulis bila ada sumber resmi/ilmiah');
      if (teks(raw.ambang.teks)) ambang = { teks: teks(raw.ambang.teks), sumber: teks(raw.ambang.sumber) };
    }
  }

  // Pengendalian
  const pgRaw = raw.pengendalian;
  const pengendalian = { pencegahan: [], hayati: [], mekanis_fisik: [], kimia: { catatan: '', bahan_aktif: [] } };
  if (pgRaw !== undefined && pgRaw !== null) {
    if (typeof pgRaw !== 'object' || Array.isArray(pgRaw)) g('"pengendalian" harus objek { pencegahan, hayati, mekanis_fisik, kimia }');
    else {
      for (const k of Object.keys(pgRaw)) if (!k.startsWith('_') && !KOLOM_PENGENDALIAN.includes(k)) p(`kolom "pengendalian.${k}" tidak dikenal (diabaikan)`);
      // Isi yang bukan teks dulu terbuang diam-diam (mis. catatan kimia berupa array → callout tanpa catatan).
      const daftarSah = (v, jalur) => {
        if (v === undefined || v === null) return;
        if (!Array.isArray(v)) g(`"${jalur}" harus berupa array`);
        else if (v.some((x) => typeof x !== 'string')) g(`"${jalur}" harus berisi teks saja`);
      };
      for (const k of ['pencegahan', 'hayati', 'mekanis_fisik']) {
        daftarSah(pgRaw[k], `pengendalian.${k}`);
        pengendalian[k] = daftarTeks(pgRaw[k]);
      }
      if (kosong(pgRaw.pencegahan)) g('kolom wajib "pengendalian.pencegahan" kosong/tidak ada');
      const km = pgRaw.kimia;
      if (km !== undefined && km !== null && (typeof km !== 'object' || Array.isArray(km))) g('"pengendalian.kimia" harus objek { catatan, bahan_aktif }');
      else {
        if (!km || kosong(km.catatan)) g('kolom wajib "pengendalian.kimia.catatan" kosong/tidak ada');
        else if (typeof km.catatan !== 'string') g('"pengendalian.kimia.catatan" harus berupa teks');
        if (km) daftarSah(km.bahan_aktif, 'pengendalian.kimia.bahan_aktif');
        pengendalian.kimia = { catatan: teks(km && km.catatan), bahan_aktif: daftarTeks(km && km.bahan_aktif) };
      }
    }
  }
  const ba = pengendalian.kimia.bahan_aktif;
  for (const [nama, re] of BAHAN_TERLARANG) {
    if (ba.some((b) => re.test(b))) g(`pengendalian.kimia.bahan_aktif memuat ${nama} — bahan aktif terlarang, hapus`);
  }
  if (ba.some((b) => /metil\s*bromida|methyl\s*bromide/i.test(b))) p('bahan aktif metil bromida hanya untuk fumigasi karantina/prapengapalan, bukan aplikasi di lapangan — periksa kembali');
  if (ba.some((b) => /karbofuran|carbofuran/i.test(b)) && inang.some((t) => /sayur/i.test(tanaman[t].kategori || ''))) {
    p('bahan aktif karbofuran tidak boleh dianjurkan untuk sayuran — periksa kembali');
  }
  if ([pengendalian.kimia.catatan, ...ba].some((x) => DOSIS_RE.test(x))) p('pengendalian.kimia tampaknya mencantumkan dosis — jangan menulis dosis, arahkan pembaca ke label');

  // Halaman terkait (format; keberadaan halaman diperiksa di renderOpt)
  const halamanTerkait = [];
  for (const u of daftarTeks(raw.halaman_terkait)) {
    if (!URL_INTERNAL_RE.test(u)) g(`halaman_terkait "${u}" harus URL internal yang diawali dan diakhiri "/" (mis. /pangan/hama-penyakit-padi/)`);
    else if (!halamanTerkait.includes(u)) halamanTerkait.push(u);
  }

  // Tag HTML di kolom teks
  jelajahTeks(raw, '', (jalur, s) => {
    if (TAG_RE.test(s)) g(`tag HTML tidak diizinkan di "${jalur}" — tulis teks polos; nama ilmiah cukup diapit _garis bawah_`);
  });

  const nama = teks(raw.nama);
  const bisaDirender = slugSah && nama && katSah;
  if (!bisaDirender) return { galat, peringatan, opt: null };
  const opt = {
    slug: base,
    nama: polos(nama), // teks polos untuk <title>, remah roti, JSON-LD, pencarian, JSON & CSV
    _namaHtml: miring(nama), // untuk HTML: "Busuk _Phytophthora_" → Busuk <em>Phytophthora</em>
    nama_lain: daftarTeks(raw.nama_lain),
    nama_ilmiah: teks(raw.nama_ilmiah),
    penulis_takson: teks(raw.penulis_takson),
    kategori,
    golongan: teks(raw.golongan),
    taksonomi: teks(raw.taksonomi),
    tanaman_inang: inang,
    inang_lain: teks(raw.inang_lain),
    bagian_diserang: daftarTeks(raw.bagian_diserang),
    fase_rentan: teks(raw.fase_rentan),
    ringkas: teks(raw.ringkas),
    gejala: daftarTeks(raw.gejala),
    ciri: daftarTeks(raw.ciri),
    dampak: teks(raw.dampak),
    tanda: teks(raw.tanda),
    bioekologi: teks(raw.bioekologi),
    faktor_pemicu: daftarTeks(raw.faktor_pemicu),
    ambang,
    pengendalian,
    vektor: teks(raw.vektor),
    musuh_alami: daftarTeks(raw.musuh_alami),
    status: daftarTeks(raw.status),
    sebaran: teks(raw.sebaran),
    terkait: daftarTeks(raw.terkait).filter((x, i, a) => a.indexOf(x) === i),
    halaman_terkait: halamanTerkait,
    catatan: teks(raw.catatan),
    sumber,
    diperbarui: tanggalSah(diperbarui) ? diperbarui : '', // tanggal tidak sah (sudah galat) → pakai tanggal build
    url: `/opt/${kategori}/${base}/`,
    _file: file,
    _inang: inang.map((t) => tanaman[t]),
    _terkait: []
  };
  return { galat, peringatan, opt };
}

/** Peta tanaman situs: komoditas (pangan/hortikultura/perkebunan) + pohon (kehutanan). */
function petaTanamanDariData(data, peta = {}) {
  const out = {};
  for (const k of Object.values((data && data.komoditas) || {})) {
    if (!k || !k.slug) continue;
    out[k.slug] = {
      slug: k.slug, nama: k.nama || k.slug, kelompok: KELOMPOK_ID.includes(k.kelompok) ? k.kelompok : 'lainnya',
      halaman: k.halaman || '', kategori: k.kategori || '', jenis: 'komoditas', file: k._file || `src/data/komoditas/${k.slug}.json`, peta: punya(peta, k.slug) ? peta[k.slug] : null
    };
  }
  for (const p of Object.values((data && data.pohon) || {})) {
    if (!p || !p.slug || out[p.slug]) continue;
    out[p.slug] = {
      slug: p.slug, nama: p.nama || p.slug, kelompok: 'kehutanan', halaman: p.halaman || '', kategori: '',
      jenis: 'pohon', file: p._file || `src/data/pohon/${p.slug}.json`, peta: punya(peta, p.slug) ? peta[p.slug] : null
    };
  }
  return out;
}

/** Komoditas situs yang dipetakan modul peta potensi: { slugKomoditas: { slug, nama } } (dibaca dari konfigurasi peta). */
function bacaPetaKomoditas(root) {
  const f = path.join(root, 'src', 'data', 'potensi', '_konfigurasi.json');
  const out = {};
  if (!fs.existsSync(f)) return out;
  const kfg = readJSON(f, null); // galat konfigurasi dilaporkan modul peta, bukan modul ini
  for (const k of (kfg && Array.isArray(kfg.komoditas) ? kfg.komoditas : [])) {
    if (!k || typeof k.slug !== 'string' || !SLUG_RE.test(k.slug)) continue;
    for (const s of Array.isArray(k.komoditas_situs) ? k.komoditas_situs : []) {
      if (typeof s === 'string' && SLUG_RE.test(s)) out[s] = { slug: k.slug, nama: typeof k.nama === 'string' ? k.nama : k.slug };
    }
  }
  return out;
}

/**
 * Susun basis data OPT dari entri berkas yang sudah dibaca: [{ base, file, raw }].
 * Dipisah dari loadOpt agar bisa diuji tanpa berkas.
 */
export function susunOpt(entri, report, data, opsi = {}) {
  const tanaman = petaTanamanDariData(data, opsi.peta || {});
  const semuaSlug = new Set(entri.map((e) => e.base));
  const slugDipakai = new Map();
  const daftar = [];
  for (const e of entri) {
    const hasil = periksaOpt(e.raw, e.base, e.file, tanaman);
    report.errors.push(...hasil.galat);
    report.warnings.push(...hasil.peringatan);
    const s = e.raw && typeof e.raw.slug === 'string' ? e.raw.slug : '';
    if (s) {
      if (slugDipakai.has(s)) report.errors.push(`${e.file}: slug "${s}" ganda (juga dipakai ${slugDipakai.get(s)})`);
      else slugDipakai.set(s, e.file);
    }
    if (hasil.opt) daftar.push(hasil.opt);
  }
  daftar.sort(urutNama);
  const bySlug = Object.fromEntries(daftar.map((o) => [o.slug, o]));
  for (const o of daftar) {
    for (const t of o.terkait) {
      if (t === o.slug) report.warnings.push(`${o._file}: "terkait" menunjuk dirinya sendiri ("${t}") — diabaikan`);
      else if (!semuaSlug.has(t)) report.errors.push(`${o._file}: terkait "${t}" tidak ada di src/data/opt/`);
    }
  }
  // OPT terkait dua arah: yang dirujuk berkas ini dulu, lalu yang merujuk berkas ini.
  for (const o of daftar) o._terkait = o.terkait.filter((t) => punya(bySlug, t)).map((t) => bySlug[t]).filter((x) => x !== o);
  for (const o of daftar) for (const lain of [...o._terkait]) if (!lain._terkait.includes(o)) lain._terkait.push(o);

  const byTanaman = {};
  for (const o of daftar) for (const t of o._inang) (byTanaman[t.slug] ||= []).push(o);

  // Satu baris saja (bukan satu per tanaman) agar keluaran --check tim lain tidak kebanjiran selama data disusun.
  if (entri.length) {
    const tanpa = Object.values(tanaman).filter((t) => !byTanaman[t.slug])
      .sort((a, b) => KELOMPOK_ID.indexOf(a.kelompok) - KELOMPOK_ID.indexOf(b.kelompok) || a.nama.localeCompare(b.nama, 'id'));
    if (tanpa.length) {
      report.warnings.push(`src/data/opt/: ${tanpa.length} dari ${Object.keys(tanaman).length} tanaman (src/data/komoditas|pohon) belum punya satu pun OPT — ${tanpa.map((t) => t.slug).join(', ')}`);
    }
  }
  return { daftar, bySlug, byTanaman, tanaman };
}

// ---------------------------------------------------------------- antarmuka build
/** Muat & validasi src/data/opt/*.json. Dipanggil sesudah loadAllData(). */
export function loadOpt(root, report, data) {
  const dir = path.join(root, 'src', 'data', 'opt');
  const entri = [];
  for (const file of listFiles(dir, '.json')) {
    const nama = path.basename(file);
    if (nama.startsWith('_') || isTempName(nama)) continue;
    const raw = readJSON(file, report.errors);
    if (raw === null) continue; // galat JSON sudah dicatat readJSON
    entri.push({ base: path.basename(file, '.json'), file: rel(file), raw });
  }
  return susunOpt(entri, report, data, { peta: bacaPetaKomoditas(root) });
}

const KOSONG = Object.freeze({ daftar: [], bySlug: {}, byTanaman: {}, tanaman: {} });

function dbOpt(ctx) {
  const d = ctx && ctx.data && ctx.data.opt;
  if (!d || !Array.isArray(d.daftar)) return { ...KOSONG, tanaman: petaTanamanDariData(ctx && ctx.data) };
  if (!d.tanaman) d.tanaman = petaTanamanDariData(ctx.data);
  return d;
}

/** Semua URL halaman yang dibangkitkan modul ini (didaftarkan sebelum artikel diproses). */
export function optUrls(ctx) {
  const db = dbOpt(ctx);
  return [
    ...KATEGORI.map((k) => `/opt/${k}/`),
    ...db.daftar.map((o) => o.url),
    '/opt/tanaman/',
    ...Object.keys(db.byTanaman).sort().map((s) => `/opt/tanaman/${s}/`)
  ];
}

/** Dataset turunan "opt-tanaman" untuk Pusat Data: satu baris per pasangan OPT × tanaman inang. */
export function optDatasets(ctx) {
  const db = dbOpt(ctx);
  if (!db.daftar.length) return [];
  const baris = [];
  for (const o of db.daftar) {
    for (const t of o._inang) {
      baris.push({
        tanaman: t.nama, kelompok: t.kelompok, opt: o.nama, nama_ilmiah: polos(o.nama_ilmiah), kategori: o.kategori,
        golongan: infoGolongan(o.kategori, o.golongan)[1].toLowerCase(), bagian_diserang: o.bagian_diserang.map(polos).join(', '),
        fase_rentan: polos(o.fase_rentan), halaman: o.url
      });
    }
  }
  baris.sort((a, b) => a.tanaman.localeCompare(b.tanaman, 'id') || KATEGORI.indexOf(a.kategori) - KATEGORI.indexOf(b.kategori) || a.opt.localeCompare(b.opt, 'id'));
  return [{
    slug: 'opt-tanaman', kategori: 'budidaya', judul: 'Organisme pengganggu tanaman (OPT) per tanaman',
    deskripsi: 'Pasangan tanaman inang dan organisme pengganggunya (hama, penyakit, gulma): nama ilmiah, golongan, bagian yang diserang, dan fase tanaman yang paling rentan.',
    sumber: { nama: 'Serum78 — dihimpun dari pustaka perlindungan tanaman (lihat halaman tiap OPT)' },
    halaman: '/opt/',
    kolom: [
      { id: 'tanaman', label: 'Tanaman', tipe: 'teks' }, { id: 'kelompok', label: 'Kelompok', tipe: 'teks' },
      { id: 'opt', label: 'OPT', tipe: 'teks' }, { id: 'nama_ilmiah', label: 'Nama ilmiah', tipe: 'teks' },
      { id: 'kategori', label: 'Kategori', tipe: 'teks' }, { id: 'golongan', label: 'Golongan', tipe: 'teks' },
      { id: 'bagian_diserang', label: 'Bagian diserang', tipe: 'teks' }, { id: 'fase_rentan', label: 'Fase rentan', tipe: 'teks' },
      { id: 'halaman', label: 'Halaman', tipe: 'teks' }
    ],
    baris
  }];
}

/** Isi /data/opt.json (dipakai aplikasi pendataan & peneliti). */
export function optJson(ctx) {
  const db = dbOpt(ctx);
  return {
    versi: (ctx && ctx.buildDate) || new Date().toISOString().slice(0, 10),
    jumlah: db.daftar.length,
    opt: db.daftar.map((o) => ({
      slug: o.slug, nama: o.nama, nama_lain: o.nama_lain.map(polos), nama_ilmiah: polos(o.nama_ilmiah), kategori: o.kategori, golongan: o.golongan,
      tanaman_inang: o.tanaman_inang, bagian_diserang: o.bagian_diserang.map(polos), ringkas: polos(o.ringkas), url: o.url
    }))
  };
}

// ---------------------------------------------------------------- urutan & status
/** Nama & slug tanaman (huruf kecil; tanda hubung slug → spasi) untuk aturan "utama" yang persis. */
function kumpulanNama(list) {
  const s = new Set();
  for (const t of list || []) {
    if (t && t.nama) s.add(String(t.nama).toLowerCase());
    if (t && t.slug) s.add(String(t.slug).replace(/-/g, ' '));
  }
  return s;
}

// Kata status yang berarti satu kelompok tanaman, mis. data nyata "Gulma utama perkebunan, lahan kering, dan hutan tanaman"
// atau "… sayuran, dan perkebunan muda" (frasa yang diawali kata ini juga dihitung).
const SINONIM_KELOMPOK = {
  pangan: ['pangan', 'tanaman pangan'],
  hortikultura: ['hortikultura', 'tanaman hortikultura'],
  perkebunan: ['perkebunan', 'tanaman perkebunan', 'kebun'],
  kehutanan: ['kehutanan', 'hutan', 'hutan tanaman', 'tanaman hutan', 'pohon hutan']
};

const cacheNama = new WeakMap();
/** Nama semua tanaman situs (komoditas + pohon), disimpan per basis data. */
function namaTanamanSitus(db) {
  let s = cacheNama.get(db);
  if (!s) {
    s = kumpulanNama(Object.values(db.tanaman || {}));
    cacheNama.set(db, s);
  }
  return s;
}

/**
 * Apakah OPT berstatus "utama" untuk tanaman ini? "OPT utama" (tanpa nama tanaman) berlaku untuk semua inang;
 * "OPT utama padi" berlaku untuk "Padi sawah" dan "Padi gogo" (awalan nama). Kata yang persis nama sebuah tanaman
 * situs tidak dipakai sebagai awalan: "OPT utama kelapa" hanya untuk "Kelapa", bukan "Kelapa sawit" (dan
 * "OPT utama kelapa sawit" tidak untuk "Kelapa"). "OPT utama hortikultura" berlaku untuk semua inang kelompok itu
 * (juga sinonimnya, mis. "hutan tanaman" → kehutanan); "OPT utama sayuran" untuk inang yang kategorinya sayuran.
 * namaPersis: Set dari namaTanamanSitus(db); bila tidak diberikan, dipakai nama tanaman inang OPT ini sendiri.
 */
export function utamaUntuk(o, t, namaPersis) {
  const nama = String((t && t.nama) || '').toLowerCase();
  const slugKata = String((t && t.slug) || '').replace(/-/g, ' ');
  const kelompok = String((t && t.kelompok) || '');
  const kataKelompok = SINONIM_KELOMPOK[kelompok] || [kelompok];
  const sayuran = /sayur/i.test(String((t && t.kategori) || ''));
  let persis = namaPersis;
  for (const s of o.status || []) {
    const m = /\butama\b(.*)$/i.exec(polos(s));
    if (!m) continue;
    const sisa = m[1].replace(/\([^)]*\)/g, ' ').replace(/^\s*(?:pada|di|untuk)\s+/i, '').replace(/^\s*tanaman\s+/i, '').trim().toLowerCase();
    if (!sisa) return true;
    for (const b of sisa.split(/\s*(?:,|;|\/|&|\bdan\b|\batau\b)\s*/).map((x) => x.trim()).filter(Boolean)) {
      if (b === 'nasional' || b === 'indonesia') return true;
      if (kelompok && kataKelompok.some((k) => b === k || b.startsWith(k + ' '))) return true; // juga "perkebunan muda"
      if (sayuran && (b === 'sayuran' || b === 'sayur')) return true;
      if (b === nama || b === slugKata) return true;
      persis ||= kumpulanNama(o._inang);
      if (!persis.has(b) && [nama, slugKata].some((n) => n && n.startsWith(b + ' '))) return true;
      // Nama tanaman + keterangan, mis. data nyata "OPT utama kentang di lahan dan gudang" → "kentang di lahan".
      // Pakai nama terpanjang yang mengawali frasa: "kelapa sawit di Riau" milik kelapa sawit, bukan kelapa.
      let awal = '';
      for (const x of persis) if (x.length > awal.length && b.startsWith(x + ' ')) awal = x;
      if (awal && (awal === nama || awal === slugKata)) return true;
    }
  }
  return false;
}

/** Urutan panel: status "utama" (untuk tanaman ini) dulu, lalu hama, penyakit, gulma; lalu nama. */
export function urutPanel(list, t, namaPersis) {
  const utama = new Map(list.map((o) => [o, utamaUntuk(o, t, namaPersis)])); // sekali per OPT, bukan per perbandingan
  return [...list].sort((a, b) => (Number(utama.get(b)) - Number(utama.get(a)))
    || (KATEGORI.indexOf(a.kategori) - KATEGORI.indexOf(b.kategori)) || urutNama(a, b));
}

function lencanaKategori(o) {
  const info = INFO_KATEGORI[o.kategori];
  return `<span class="badge ${info.lencana}">${esc(info.label)}</span>`;
}

function lencanaStatus(s) {
  const cls = /optk|invasif/i.test(s) ? ' badge-red' : /utama|penting/i.test(s) ? ' badge-gold' : '';
  return `<span class="badge${cls}">${miring(s)}</span>`;
}

// ---------------------------------------------------------------- potongan HTML
function tabel(head, rows, opsi = {}) {
  if (!rows.length) return '';
  const th = head.map((h) => `<th scope="col">${esc(h)}</th>`).join('');
  const body = rows.map((r) => `<tr>${r.map((c, i) => (i === 0 ? `<th scope="row">${c}</th>` : `<td>${c}</td>`)).join('')}</tr>`).join('');
  return `<div class="table-wrap"><table${opsi.cls ? ` class="${opsi.cls}"` : ''}>${opsi.caption ? `<caption>${esc(opsi.caption)}</caption>` : ''}<thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`;
}

/** Kartu OPT. opsi.meta: 'kategori' (lencana + golongan), 'golongan', atau 'inang' (nama tanaman inang). */
function kartuOpt(o, opsi = {}) {
  const gol = infoGolongan(o.kategori, o.golongan)[1];
  let meta;
  if (opsi.meta === 'inang') {
    const nama = o._inang.map((t) => t.nama);
    meta = `<span>${esc(nama.slice(0, 3).join(', '))}${nama.length > 3 ? ` +${nama.length - 3}` : ''}</span>`;
  } else if (opsi.meta === 'golongan') {
    meta = `<span>${esc(gol)}</span>${o.bagian_diserang.length ? `<span>${esc(o.bagian_diserang.slice(0, 3).map(polos).join(', '))}</span>` : ''}`;
  } else {
    meta = `${lencanaKategori(o)}<span>${esc(gol)}</span>`;
  }
  return `<a class="card opt-card" href="${esc(o.url)}"><h3>${namaHtml(o)}</h3><p class="opt-ilmiah">${namaIlmiahHtml(o.nama_ilmiah)}</p><p>${miring(o.ringkas)}</p><span class="card-meta">${meta}</span></a>`;
}

/** Panel "Basis data OPT: hama, penyakit & gulma" satu tanaman (judul dibedakan dari bagian "Hama dan penyakit" artikel di daftar isi) (dipakai panel konten dan sisipan otomatis). */
function htmlPanelOpt(ctx, t, list) {
  const persis = namaTanamanSitus(dbOpt(ctx));
  const utama = new Map(list.map((o) => [o, utamaUntuk(o, t, persis)]));
  const urut = urutPanel(list, t, persis);
  const tampil = urut.slice(0, BATAS_PANEL);
  const id = `opt-${t.slug}`;
  const nk = namaKecil(t.nama);
  // Dua kolom saja agar muat di layar 320 px: kategori jadi lencana di samping nama, golongan di baris nama ilmiah.
  const rows = tampil.map((o) => [
    `<a href="${esc(o.url)}">${namaHtml(o)}</a> ${lencanaKategori(o)}${utama.get(o) ? ' <span class="badge badge-gold">utama</span>' : ''}<br><span class="opt-sci">${namaIlmiahHtml(o.nama_ilmiah)}${o.nama_ilmiah ? ' · ' : ''}${esc(infoGolongan(o.kategori, o.golongan)[1])}</span>`,
    o.bagian_diserang.length ? o.bagian_diserang.map(miring).join(', ') : '–'
  ]);
  const lebih = urut.length > tampil.length ? `<p class="small">Menampilkan ${tampil.length} dari ${urut.length} OPT. Daftar lengkap, gejala, dan cara pengendaliannya ada di halaman OPT ${esc(nk)}.</p>` : '';
  return `<section class="panel soil opt-panel" id="${esc(id)}" aria-labelledby="${esc(id)}-judul">
  <div class="panel-head">${iconBox('hama')}<div><h2 id="${esc(id)}-judul">Basis data OPT: hama, penyakit &amp; gulma</h2><p>${esc(t.nama)} · ${esc(ringkasHitungPendek(hitungKategori(list)))}</p></div></div>
  <div class="panel-body">${tabel(['OPT', 'Bagian diserang'], rows, { cls: 'table-compact opt-panel-tabel' })}${lebih}</div>
  <div class="panel-foot"><span>Sumber: basis data OPT Serum78 (rujukan di halaman tiap OPT)</span><a class="btn btn-sm" href="/opt/tanaman/${esc(t.slug)}/">${icon('hama')}Lihat semua OPT ${esc(nk)}</a></div>
</section>`;
}

// ---------------------------------------------------------------- panel konten
function panelOpt(ctx, attrs) {
  const slug = attrs.tanaman || attrs.komoditas || attrs.pohon;
  if (!slug) throw new Error('panel "opt" butuh atribut data-tanaman (atau data-komoditas / data-pohon)');
  const db = dbOpt(ctx);
  const t = punya(db.tanaman, slug) ? db.tanaman[slug] : null;
  if (!t) throw new Error(`panel "opt": tanaman "${slug}" tidak ditemukan di src/data/komoditas/ atau src/data/pohon/`);
  const list = (punya(db.byTanaman, slug) && db.byTanaman[slug]) || [];
  if (!list.length) {
    const tautan = ctx.pageUrls && ctx.pageUrls.has('/opt/') ? ' di <a href="/opt/">basis data OPT</a>' : '';
    return { title: '', id: '', html: `<div class="callout note"><p>Data hama, penyakit, dan gulma ${esc(namaKecil(t.nama))} sedang disusun${tautan}.</p></div>` };
  }
  return { title: 'Basis data OPT: hama, penyakit & gulma', id: `opt-${slug}`, html: htmlPanelOpt(ctx, t, list) };
}

function panelOptIndeks(ctx) {
  const db = dbOpt(ctx);
  const h = hitungKategori(db.daftar);
  const kartu = KATEGORI.map((k) => {
    const info = INFO_KATEGORI[k];
    return `<a class="card" href="/opt/${k}/"><div class="card-top">${iconBox(info.ikon)}<h3>${esc(info.judul)}</h3></div><p>${esc(info.deskripsi)}</p><span class="card-meta">${h[k] ? `${h[k]} ${k}` : 'segera'}</span></a>`;
  }).join('');
  const nTanaman = Object.keys(db.byTanaman).length;
  let perTanaman = '';
  for (const [k, , panjang] of KELOMPOK) {
    const anggota = Object.values(db.tanaman).filter((t) => t.kelompok === k && db.byTanaman[t.slug]).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    if (!anggota.length) continue;
    perTanaman += `<h3 id="opt-kelompok-${k}">${esc(panjang)}</h3><ul class="chips">${anggota.map((t) => `<li><a class="chip" href="/opt/tanaman/${esc(t.slug)}/">${esc(t.nama)} (${db.byTanaman[t.slug].length})</a></li>`).join('')}</ul>`;
  }
  const az = db.daftar.length
    ? `<details class="opt-az"><summary>Tampilkan ${db.daftar.length} OPT (A–Z)</summary><ul class="opt-az-list">${db.daftar.map((o) => `<li><a href="${esc(o.url)}">${namaHtml(o)}</a> <span class="opt-sci">${namaIlmiahHtml(o.nama_ilmiah)}</span></li>`).join('')}</ul></details>`
    : '';
  // Judul h2 sebelum kartu (h3): panel biasanya langsung sesudah paragraf pengantar, jadi tanpa ini h1 → h3.
  const html = `<div class="opt-indeks">
<p class="small muted">${db.daftar.length ? `Basis data berisi ${db.daftar.length} OPT (${esc(ringkasHitung(h))}) pada ${nTanaman} tanaman.` : 'Basis data OPT sedang disusun.'}</p>
<h2 id="opt-per-kategori">Cari menurut kategori</h2>
<div class="cards">${kartu}</div>
<h2 id="opt-per-tanaman">Cari menurut tanaman</h2>
${perTanaman || '<p class="muted">Daftar tanaman akan tampil setelah data OPT tersedia.</p>'}
<p><a href="/opt/tanaman/">Semua tanaman beserta jumlah OPT-nya ${icon('panah')}</a></p>
${az ? `<h2 id="opt-a-z">Daftar A–Z</h2>\n${az}` : ''}
</div>`;
  return { title: 'Basis data OPT', id: 'opt-indeks', html };
}

registerPanel('opt', panelOpt);
registerPanel('opt-indeks', panelOptIndeks);

// ---------------------------------------------------------------- sisipan otomatis di halaman budidaya
const RE_PANEL_OPT = /data-panel\s*=\s*["']opt["']/i;
const cacheHalaman = new WeakMap();

function tanamanPerHalaman(db) {
  let m = cacheHalaman.get(db);
  if (!m) {
    m = new Map();
    for (const t of Object.values(db.tanaman)) {
      if (!t.halaman) continue;
      if (!m.has(t.halaman)) m.set(t.halaman, []);
      m.get(t.halaman).push(t);
    }
    for (const arr of m.values()) arr.sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    cacheHalaman.set(db, m);
  }
  return m;
}

/** HTML yang disisipkan di akhir badan artikel (sebelum "Sumber & rujukan"); '' bila tidak ada. */
export function optAfterArticle(ctx, page, bodyHtml) {
  const db = dbOpt(ctx);
  if (!db.daftar.length || !page || !page.url) return '';
  // Penulis sudah menaruh panel sendiri → jangan digandakan.
  if (RE_PANEL_OPT.test(page.body || '') || /class="panel[^"]*\bopt-panel\b/.test(bodyHtml || '')) return '';
  return (tanamanPerHalaman(db).get(page.url) || [])
    .filter((t) => (db.byTanaman[t.slug] || []).length)
    .map((t) => htmlPanelOpt(ctx, t, db.byTanaman[t.slug]))
    .join('\n');
}

// ---------------------------------------------------------------- render halaman
function catatTautan(api, dari, html) {
  if (!api.allLinks) return;
  for (const m of html.matchAll(/\shref="(\/[^"]*)"/g)) {
    const href = m[1].replace(/&amp;/g, '&');
    if (!href.startsWith('/assets/')) api.allLinks.push({ from: `opt:${dari}`, href });
  }
}

function tulisHalaman(ctx, api, h) {
  api.put(h.url.slice(1) + 'index.html', renderDocument(ctx, {
    title: h.title, metaTitle: h.metaTitle, description: h.description, path: h.url, main: h.main,
    active: '', jsonLd: h.jsonLd, ogType: h.ogType, noindex: h.noindex
  }));
  catatTautan(api, h.dari, h.main);
  if (h.noindex) return;
  if (h.cari) api.searchIndex.push(h.cari);
  api.sitemap.push({ loc: h.url, lastmod: h.lastmod || ctx.buildDate });
}

function disclaimer(ctx) {
  return ctx.site && ctx.site.disclaimer ? `<p class="disclaimer">${icon('info')} ${esc(ctx.site.disclaimer)}</p>` : '';
}

function collectionLd(ctx, nama, deskripsi, url, list) {
  return {
    '@context': 'https://schema.org', '@type': 'CollectionPage', name: nama, description: deskripsi, url: ctx.site.url + url, inLanguage: 'id',
    hasPart: list.slice(0, 50).map((o) => ({ '@type': 'Article', headline: o.nama, url: ctx.site.url + o.url }))
  };
}

function judulTautan(ctx, api, db, url) {
  const p = (api.pages || []).find((x) => x.url === url);
  if (p) return p;
  let m = /^\/opt\/tanaman\/([a-z0-9-]+)\/$/.exec(url);
  if (m && punya(db.tanaman, m[1])) return { url, meta: { title: `Hama, penyakit, dan gulma ${namaKecil(db.tanaman[m[1]].nama)}`, summary: '' } };
  m = /^\/opt\/[a-z]+\/([a-z0-9-]+)\/$/.exec(url);
  if (m && punya(db.bySlug, m[1])) return { url, meta: { title: db.bySlug[m[1]].nama, summary: polos(db.bySlug[m[1]].ringkas) } };
  m = /^\/data\/([a-z0-9-]+)\/$/.exec(url);
  const ds = m && (api.datasets || []).find((d) => d.slug === m[1]);
  if (ds) return { url, meta: { title: ds.judul, summary: ds.deskripsi } };
  const seg = url.split('/').filter(Boolean).pop() || url;
  const t = seg.replace(/-/g, ' ');
  return { url, meta: { title: t.charAt(0).toUpperCase() + t.slice(1), summary: '' } };
}

function halamanOpt(ctx, api, db, o) {
  const info = INFO_KATEGORI[o.kategori];
  const gol = infoGolongan(o.kategori, o.golongan)[1];
  const ada = (u) => !!u && ctx.pageUrls.has(u.split('#')[0]);
  const crumbs = [{ name: 'Beranda', url: '/' }, { name: NAMA_BAGIAN, url: '/opt/' }, { name: info.label, url: `/opt/${o.kategori}/` }, { name: o.nama }];
  const bagian = [];
  const tambah = (id, judul, html) => { if (html) bagian.push({ id, judul, html }); };
  const kalkulator = o.kategori !== 'gulma' && ada(URL_KALKULATOR)
    ? `<p class="no-print"><a class="btn btn-sm btn-secondary" href="${URL_KALKULATOR}">${icon('kalkulator')}Hitung intensitas serangan</a></p>`
    : '';

  // Ringkasan identitas
  const fakta = [
    o.taksonomi ? ['Taksonomi', miring(o.taksonomi)] : null,
    o.nama_lain.length ? ['Nama lain', o.nama_lain.map(miring).join(', ')] : null,
    o.bagian_diserang.length ? ['Bagian yang diserang', o.bagian_diserang.map(miring).join(', ')] : null,
    o.fase_rentan ? ['Fase paling rentan', miring(o.fase_rentan)] : null
  ].filter(Boolean);
  const pembuka = fakta.length ? `<dl class="fact-grid">${fakta.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>` : '';

  // Tanaman yang diserang
  if (o._inang.length) {
    const chips = `<ul class="chips">${o._inang.map((t) => `<li>${ada(t.halaman) ? `<a class="chip" href="${esc(t.halaman)}">${esc(t.nama)}</a>` : `<span class="chip">${esc(t.nama)}</span>`}</li>`).join('')}</ul>`;
    const perTanaman = gabungKata(o._inang.map((t) => `<a href="/opt/tanaman/${esc(t.slug)}/">${esc(namaKecil(t.nama))}</a>`));
    tambah('tanaman-inang', 'Tanaman yang diserang',
      `${chips}<p class="small">Lihat semua hama, penyakit, dan gulma pada ${perTanaman}.</p>${o.inang_lain ? `<p><strong>Inang lain:</strong> ${miring(o.inang_lain)}</p>` : ''}`);
  }

  // Gejala / ciri pengenal
  if (o.kategori === 'gulma') {
    tambah('ciri-pengenal', 'Ciri pengenal', daftarHtml(o.ciri));
    tambah('gejala', 'Gejala pada tanaman', daftarHtml(o.gejala));
  } else {
    const gejala = daftarHtml(o.gejala);
    tambah('gejala', 'Gejala', gejala && !o.ambang ? gejala + kalkulator : gejala);
    tambah('ciri-pengenal', 'Ciri pengenal', daftarHtml(o.ciri));
  }
  tambah('dampak', 'Dampak', paragrafHtml(o.dampak));
  tambah('tanda', 'Tanda', paragrafHtml(o.tanda));
  tambah('bioekologi', 'Bioekologi', paragrafHtml(o.bioekologi));
  tambah('faktor-pemicu', 'Faktor pemicu', daftarHtml(o.faktor_pemicu));
  if (o.ambang) {
    tambah('ambang', 'Ambang pengendalian', paragrafHtml(o.ambang.teks)
      + (o.ambang.sumber ? `<p class="small muted">Sumber ambang: ${miring(o.ambang.sumber)}</p>` : '') + kalkulator);
  }

  // Pengendalian terpadu: pencegahan → hayati → mekanis/fisik → kimia (pilihan terakhir)
  const pg = o.pengendalian;
  const gulma = o.kategori === 'gulma';
  const tautPht = ada(URL_PHT) ? `<a href="${URL_PHT}">pengendalian hama terpadu (PHT)</a>` : 'pengendalian hama terpadu (PHT)';
  const tautGulma = ada(ARTIKEL_KATEGORI.gulma) ? `<a href="${ARTIKEL_KATEGORI.gulma}">pengendalian gulma terpadu</a>` : 'pengendalian gulma terpadu';
  let ph = gulma
    ? `<p>Urutan di bawah mengikuti prinsip ${tautGulma}: utamakan pencegahan dan kultur teknis, lalu cara hayati dan mekanis. Herbisida adalah pilihan terakhir.</p>`
    : `<p>Urutan di bawah mengikuti prinsip ${tautPht}: utamakan pencegahan dan musuh alami, lalu cara mekanis atau fisik. Pestisida kimia adalah pilihan terakhir, hanya bila serangan melewati ambang pengendalian.</p>`;
  const sub = (id, judul, isi) => (isi ? `<h3 id="${id}">${esc(judul)}</h3>${isi}` : '');
  ph += sub('pencegahan', 'Pencegahan dan kultur teknis', daftarHtml(pg.pencegahan));
  ph += sub('hayati', 'Pengendalian hayati', daftarHtml(pg.hayati));
  ph += sub('mekanis-fisik', 'Mekanis dan fisik', daftarHtml(pg.mekanis_fisik));
  const km = pg.kimia;
  const kimia = `<div class="callout warn opt-kimia"><p class="callout-title">${icon('peringatan')}${gulma ? 'Herbisida hanya bila perlu' : 'Pestisida hanya bila perlu'}</p>${paragrafHtml(km.catatan)}${km.bahan_aktif.length
    ? `<p class="opt-ba-judul"><strong>Contoh bahan aktif</strong> — pilih produk yang terdaftar untuk sasaran ini:</p><ul class="chips opt-ba">${km.bahan_aktif.map((b) => `<li><span class="chip">${miring(b)}</span></li>`).join('')}</ul>`
    : ''}<p><strong>${esc(KALIMAT_LABEL)}</strong>${ada(URL_PESTISIDA) ? ` <a href="${URL_PESTISIDA}">Cara aman memakai pestisida</a>.` : ''}</p></div>`;
  ph += sub('kimia', gulma ? 'Kimia: herbisida (pilihan terakhir)' : 'Kimia (pilihan terakhir)', kimia);
  tambah('pengendalian', 'Pengendalian terpadu', ph);

  tambah('vektor', 'Vektor (penular)', paragrafHtml(o.vektor));
  tambah('musuh-alami', 'Musuh alami', daftarHtml(o.musuh_alami));
  const catatan = o.catatan ? `<div class="callout note"><p class="callout-title">${icon('info')}Catatan</p>${paragrafHtml(o.catatan)}</div>` : '';
  const ss = paragrafHtml(o.sebaran) + (o.status.length ? `<p class="opt-status"><strong>Status:</strong> ${o.status.map(lencanaStatus).join(' ')}</p>` : '');
  if (ss) tambah('sebaran-status', 'Sebaran & status', ss + catatan);
  else tambah('catatan', 'Catatan', paragrafHtml(o.catatan));
  tambah('opt-terkait', 'OPT terkait', o._terkait.length ? `<div class="cards">${o._terkait.map((x) => kartuOpt(x, { meta: 'kategori' })).join('')}</div>` : '');

  const bacaan = [];
  for (const u of [...o.halaman_terkait, ARTIKEL_KATEGORI[o.kategori], URL_PHT, URL_PESTISIDA]) {
    if (!ada(u) || bacaan.some((b) => b.url === u || b.url.split('#')[0] === u.split('#')[0])) continue;
    bacaan.push({ ...judulTautan(ctx, api, db, u.split('#')[0]), url: u });
  }
  tambah('bacaan-terkait', 'Bacaan terkait', bacaan.length ? api.pageListHtml(bacaan) : '');

  const sumber = api.sourcesHtml(o.sumber.map((s) => ({ title: polos(s.judul), publisher: polos(s.penerbit), year: s.tahun, url: s.url, note: polos(s.catatan) })));
  const tocItems = [...bagian.map((b) => ({ id: b.id, text: b.judul })), ...(sumber ? [{ id: 'sumber-judul', text: 'Sumber & rujukan' }] : [])];
  const toc = tocItems.length >= 3
    ? `<aside class="toc-aside" aria-label="Daftar isi"><details class="toc" open><summary>Daftar isi</summary><ol>${tocItems.map((t) => `<li><a href="#${esc(t.id)}">${esc(t.text)}</a></li>`).join('')}</ol></details></aside>`
    : '';
  const lencana = [lencanaKategori(o), `<span class="badge">${esc(gol)}</span>`, ...o.status.map(lencanaStatus)].join('');
  const meta = [
    o.diperbarui ? `<span>${icon('kalender')}Diperbarui ${esc(fmtDate(o.diperbarui))}</span>` : '',
    o._inang.length ? `<span>${icon('daun')}${o._inang.length} tanaman inang</span>` : '',
    o.sumber.length ? `<span>${icon('sumber')}${o.sumber.length} sumber</span>` : ''
  ].join('');
  const main = `<div class="wrap">
<header class="page-head">
${breadcrumbHtml(crumbs)}
<h1>${namaHtml(o)}</h1>
<p class="opt-ilmiah">${namaIlmiahHtml(o.nama_ilmiah)}${o.penulis_takson ? ` <span class="opt-penulis">${esc(o.penulis_takson)}</span>` : ''}</p>
<div class="opt-meta">${lencana}</div>
<p class="lead">${miring(o.ringkas)}</p>
${meta ? `<div class="page-meta">${meta}</div>` : ''}
</header>
<div class="article-layout${toc ? '' : ' no-toc'}">
<article class="prose">
${pembuka}
${bagian.map((b) => `<h2 id="${esc(b.id)}">${esc(b.judul)}</h2>\n${b.html}`).join('\n')}
${sumber}
${disclaimer(ctx)}
</article>
${toc}
</div>
</div>`;
  const ilmiah = polos(o.nama_ilmiah);
  const org = { '@type': 'Organization', name: ctx.site.name, url: ctx.site.url };
  tulisHalaman(ctx, api, {
    url: o.url, dari: o.slug, main, ogType: 'article', lastmod: o.diperbarui || ctx.buildDate,
    title: o.nama,
    metaTitle: `${o.nama}${ilmiah ? ` (${ilmiah})` : ''}: ${gulma ? 'ciri' : 'gejala'} dan pengendalian — ${ctx.site.name}`,
    description: polos(o.ringkas),
    jsonLd: [breadcrumbLd(ctx, crumbs), {
      '@context': 'https://schema.org', '@type': 'Article', headline: ilmiah ? `${o.nama} (${ilmiah})` : o.nama, description: polos(o.ringkas), inLanguage: 'id',
      dateModified: o.diperbarui || ctx.buildDate, mainEntityOfPage: ctx.site.url + o.url, author: org, publisher: org,
      about: { '@type': 'Taxon', name: ilmiah || o.nama, alternateName: [o.nama, ...o.nama_lain.map(polos)] }
    }],
    cari: {
      u: o.url, t: ilmiah ? `${o.nama} (${ilmiah})` : o.nama, s: polos(o.ringkas), c: 'OPT',
      k: [...o.nama_lain.map(polos), ...o._inang.map((t) => t.nama)].join(' '), h: [info.label, gol, ...o.bagian_diserang.map(polos)].join(' · ')
    }
  });
}

function halamanKategori(ctx, api, db, kat) {
  const info = INFO_KATEGORI[kat];
  const url = `/opt/${kat}/`;
  const list = db.daftar.filter((o) => o.kategori === kat);
  const h = hitungKategori(db.daftar);
  const crumbs = [{ name: 'Beranda', url: '/' }, { name: NAMA_BAGIAN, url: '/opt/' }, { name: info.label }];
  const grup = GOLONGAN[kat].map(([id, label, ket]) => ({ id, label, ket, isi: list.filter((o) => o.golongan === id) }));
  const asing = list.filter((o) => !GOLONGAN_ID[kat].includes(o.golongan)); // golongan salah (sudah galat) tetap tampil di pratinjau
  if (asing.length) grup.push({ id: 'tak-dikenal', label: 'Golongan belum sah', ket: '', isi: asing });
  const terisi = grup.filter((g) => g.isi.length);
  const loncat = terisi.length > 1
    ? `<nav class="opt-loncat no-print" aria-label="Lompat ke golongan"><ul class="chips">${terisi.map((g) => `<li><a class="chip" href="#g-${esc(g.id)}">${esc(g.label)} (${g.isi.length})</a></li>`).join('')}</ul></nav>`
    : '';
  const isi = terisi.map((g) => `<h2 class="group-title" id="g-${esc(g.id)}">${esc(g.label)} <span class="badge">${g.isi.length}</span></h2>
${g.ket ? `<p class="small muted opt-ket">${miring(g.ket)}</p>` : ''}<div class="cards">${g.isi.map((o) => kartuOpt(o, { meta: 'inang' })).join('')}</div>`).join('\n');
  const lain = KATEGORI.filter((k) => k !== kat).map((k) => `<li><a class="chip" href="/opt/${k}/">${esc(INFO_KATEGORI[k].judul)} (${h[k]})</a></li>`).join('');
  const main = `<div class="wrap">
<header class="page-head">
${breadcrumbHtml(crumbs)}
<div class="card-top">${iconBox(info.ikon)}<h1>${esc(info.judul)}</h1></div>
<p class="lead">${esc(info.deskripsi)}</p>
<div class="page-meta"><span>${icon(info.ikon)}${list.length} ${kat}</span>${terisi.length ? `<span>${icon('buku')}${terisi.length} golongan</span>` : ''}</div>
</header>
${loncat}
${list.length ? isi : `<div class="empty"><p>Data ${esc(info.label.toLowerCase())} sedang disusun.</p></div>`}
<h2 class="group-title" id="lihat-juga">Lihat juga</h2>
<ul class="chips">${lain}<li><a class="chip" href="/opt/tanaman/">OPT per tanaman</a></li></ul>
${disclaimer(ctx)}
</div>`;
  tulisHalaman(ctx, api, {
    url, dari: kat, main, title: info.judul, metaTitle: `${info.judul}: daftar, gejala, dan pengendalian — ${ctx.site.name}`,
    description: info.deskripsi, noindex: !list.length, lastmod: tanggalTerbaru(list, ctx.buildDate),
    jsonLd: [breadcrumbLd(ctx, crumbs), collectionLd(ctx, info.judul, info.deskripsi, url, list)],
    cari: { u: url, t: info.judul, s: info.deskripsi, c: 'OPT', k: GOLONGAN[kat].map((g) => g[1]).join(' '), h: '' }
  });
}

function halamanTanaman(ctx, api, db, t, list) {
  const url = `/opt/tanaman/${t.slug}/`;
  const nk = namaKecil(t.nama);
  const h = hitungKategori(list);
  const judul = `Hama, penyakit, dan gulma ${nk}`;
  const lead = `Basis data Serum78 mencatat ${ringkasHitung(h)} pada ${nk} — lengkap dengan gejala, bagian yang diserang, fase paling rentan, dan cara pengendalian terpadunya.`;
  const crumbs = [{ name: 'Beranda', url: '/' }, { name: NAMA_BAGIAN, url: '/opt/' }, { name: 'Per tanaman', url: '/opt/tanaman/' }, { name: t.nama }];
  const persis = namaTanamanSitus(db);
  const utama = new Map(list.map((o) => [o, utamaUntuk(o, t, persis)]));
  const urut = [...list].sort((a, b) => (KATEGORI.indexOf(a.kategori) - KATEGORI.indexOf(b.kategori)) || (Number(utama.get(b)) - Number(utama.get(a))) || urutNama(a, b));
  const tbl = tabel(['Nama', 'Nama ilmiah', 'Kategori', 'Bagian diserang', 'Fase rentan'], urut.map((o) => [
    `<a href="${esc(o.url)}">${namaHtml(o)}</a>`,
    namaIlmiahHtml(o.nama_ilmiah) || '–',
    lencanaKategori(o),
    o.bagian_diserang.length ? o.bagian_diserang.map(miring).join(', ') : '–',
    o.fase_rentan ? miring(o.fase_rentan) : '–'
  ]), { cls: 'table-compact opt-tabel', caption: `Ringkasan OPT ${nk}` });
  const perKat = KATEGORI.filter((k) => h[k]).map((k) => `<h2 class="group-title" id="${k}">${esc(INFO_KATEGORI[k].label)} <span class="badge">${h[k]}</span></h2>
<div class="cards">${urut.filter((o) => o.kategori === k).map((o) => kartuOpt(o, { meta: 'golongan' })).join('')}</div>`).join('\n');
  const loncat = `<nav class="opt-loncat no-print" aria-label="Lompat ke bagian"><ul class="chips"><li><a class="chip" href="#ringkasan">Ringkasan</a></li>${KATEGORI.filter((k) => h[k]).map((k) => `<li><a class="chip" href="#${k}">${esc(INFO_KATEGORI[k].label)} (${h[k]})</a></li>`).join('')}</ul></nav>`;
  const ada = (u) => !!u && ctx.pageUrls.has(u);
  const tombol = [];
  if (ada(t.halaman)) tombol.push(`<a class="btn btn-secondary" href="${esc(t.halaman)}">${icon('buku')}Panduan budidaya ${esc(nk)}</a>`);
  if (t.peta && ada(`/peta-potensi/${t.peta.slug}/`)) tombol.push(`<a class="btn btn-secondary" href="/peta-potensi/${esc(t.peta.slug)}/">${icon('peta')}Peta potensi ${esc(namaKecil(t.peta.nama))}</a>`);
  const [, labelKel, panjangKel] = infoKelompok(t.kelompok);
  const lain = Object.values(db.tanaman).filter((x) => x.kelompok === t.kelompok && x.slug !== t.slug && db.byTanaman[x.slug]).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  const main = `<div class="wrap">
<header class="page-head">
${breadcrumbHtml(crumbs)}
<div class="card-top">${iconBox('hama')}<h1>${esc(judul)}</h1></div>
<p class="lead">${esc(lead)}</p>
<div class="page-meta"><span>${icon('hama')}${list.length} OPT</span><span class="badge">${esc(labelKel)}</span></div>
</header>
${tombol.length ? `<div class="btn-row no-print opt-tautan">${tombol.join('')}</div>` : ''}
${loncat}
<h2 class="group-title" id="ringkasan">Ringkasan</h2>
${tbl}
${perKat}
${lain.length ? `<h2 class="group-title" id="tanaman-lain">${esc(panjangKel)} lainnya</h2>
<ul class="chips">${lain.map((x) => `<li><a class="chip" href="/opt/tanaman/${esc(x.slug)}/">${esc(x.nama)} (${db.byTanaman[x.slug].length})</a></li>`).join('')}</ul>` : ''}
<p><a href="/opt/tanaman/">Semua tanaman ${icon('panah')}</a></p>
${disclaimer(ctx)}
</div>`;
  tulisHalaman(ctx, api, {
    url, dari: `tanaman/${t.slug}`, main, title: judul,
    metaTitle: `${judul}: gejala dan pengendalian — ${ctx.site.name}`, description: lead, lastmod: tanggalTerbaru(list, ctx.buildDate),
    jsonLd: [breadcrumbLd(ctx, crumbs), collectionLd(ctx, judul, lead, url, urut)],
    cari: { u: url, t: judul, s: lead, c: 'OPT', k: `${t.nama} ${labelKel} hama penyakit gulma`, h: urut.slice(0, 12).map((o) => o.nama).join(' · ') }
  });
}

function halamanIndeksTanaman(ctx, api, db) {
  const url = '/opt/tanaman/';
  const h = hitungKategori(db.daftar);
  const nTanaman = Object.keys(db.byTanaman).length;
  const crumbs = [{ name: 'Beranda', url: '/' }, { name: NAMA_BAGIAN, url: '/opt/' }, { name: 'Per tanaman' }];
  const judul = 'Hama, penyakit, dan gulma per tanaman';
  const lead = 'Pilih tanaman untuk melihat semua organisme pengganggunya — hama, penyakit, dan gulma — beserta gejala, bagian yang diserang, dan cara pengendalian terpadunya.';
  let isi = '';
  for (const [k, , panjang] of KELOMPOK) {
    const anggota = Object.values(db.tanaman).filter((t) => t.kelompok === k).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    if (!anggota.length) continue;
    const ada = anggota.filter((t) => db.byTanaman[t.slug]);
    const belum = anggota.filter((t) => !db.byTanaman[t.slug]);
    isi += `<h2 class="group-title" id="k-${k}">${esc(panjang)} <span class="badge">${ada.length}</span></h2>
${ada.length ? `<ul class="page-list">${ada.map((t) => `<li><a href="/opt/tanaman/${esc(t.slug)}/"><strong>${esc(t.nama)}</strong><span>${esc(ringkasHitungPendek(hitungKategori(db.byTanaman[t.slug])))}</span></a></li>`).join('')}</ul>` : ''}
${belum.length ? `<p class="opt-belum">Belum ada data OPT: ${esc(belum.map((t) => t.nama).join(', '))}.</p>` : ''}`;
  }
  const kat = KATEGORI.map((k) => `<li><a class="chip" href="/opt/${k}/">${esc(INFO_KATEGORI[k].judul)} (${h[k]})</a></li>`).join('');
  const main = `<div class="wrap">
<header class="page-head">
${breadcrumbHtml(crumbs)}
<div class="card-top">${iconBox('hama')}<h1>${esc(judul)}</h1></div>
<p class="lead">${esc(lead)}</p>
<div class="page-meta"><span>${icon('daun')}${nTanaman} tanaman</span><span>${icon('hama')}${db.daftar.length} OPT</span></div>
</header>
<nav class="opt-loncat no-print" aria-label="Menurut kategori"><ul class="chips">${kat}</ul></nav>
${nTanaman ? isi : '<div class="empty"><p>Data OPT per tanaman sedang disusun.</p></div>'}
${disclaimer(ctx)}
</div>`;
  const anggotaLd = Object.keys(db.byTanaman).sort().map((s) => ({ nama: `Hama, penyakit, dan gulma ${namaKecil(db.tanaman[s].nama)}`, url: `/opt/tanaman/${s}/` }));
  tulisHalaman(ctx, api, {
    url, dari: 'tanaman', main, title: judul, description: lead, noindex: !nTanaman, lastmod: tanggalTerbaru(db.daftar, ctx.buildDate),
    jsonLd: [breadcrumbLd(ctx, crumbs), collectionLd(ctx, judul, lead, url, anggotaLd)],
    cari: { u: url, t: judul, s: lead, c: 'OPT', k: 'OPT per tanaman komoditas pohon', h: '' }
  });
}

/** Render halaman OPT + berkas JSON. api: lihat docs/SPEK-OPT.md §4. */
export function renderOpt(ctx, api) {
  const db = dbOpt(ctx);
  const report = api.report || { errors: [], warnings: [] };
  // Artikel bagian OPT yang namanya bentrok dengan URL bangkitan (build.mjs juga melaporkan bentrok URL).
  for (const p of api.pages || []) {
    if (p.section && p.section.slug === 'opt' && !p.isIndex && SLUG_DICADANGKAN.includes(p.slug)) {
      report.errors.push(`${p.where}: nama artikel "${p.slug}" dicadangkan untuk halaman bangkitan /opt/${p.slug}/ — ganti nama berkas`);
    }
  }
  // halaman_terkait yang belum ada (baru bisa diperiksa sekarang: semua URL situs sudah terdaftar).
  for (const o of db.daftar) {
    for (const u of o.halaman_terkait) if (!ctx.pageUrls.has(u.split('#')[0])) report.warnings.push(`${o._file}: halaman_terkait "${u}" belum ada halamannya`);
  }
  for (const k of KATEGORI) halamanKategori(ctx, api, db, k);
  for (const o of db.daftar) halamanOpt(ctx, api, db, o);
  halamanIndeksTanaman(ctx, api, db);
  for (const slug of Object.keys(db.byTanaman).sort()) halamanTanaman(ctx, api, db, db.tanaman[slug], db.byTanaman[slug]);
  api.put('data/opt.json', JSON.stringify(optJson(ctx)));
}

/** Potongan HTML untuk halaman /peta-situs/: kategori + per tanaman (bukan tiap OPT). */
export function optSitemapHtml(ctx) {
  const db = dbOpt(ctx);
  if (!db.daftar.length) return '';
  const h = hitungKategori(db.daftar);
  // Setiap halaman OPT ikut terdaftar (per kategori, A–Z), karena peta situs mengaku memuat semua halaman.
  const perKategori = (k) => db.daftar.filter((o) => o.kategori === k).sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
    .map((o) => `<li><a href="${esc(o.url || `/opt/${k}/${o.slug}/`)}">${esc(o.nama)}</a></li>`).join('');
  const kat = KATEGORI.filter((k) => h[k]).map((k) => `<li><a href="/opt/${k}/">${esc(INFO_KATEGORI[k].judul)} (${h[k]})</a><ul>${perKategori(k)}</ul></li>`).join('');
  const tanaman = Object.keys(db.byTanaman).map((s) => db.tanaman[s]).sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
    .map((t) => `<li><a href="/opt/tanaman/${esc(t.slug)}/">${esc(t.nama)} (${db.byTanaman[t.slug].length})</a></li>`).join('');
  return `<h2>${esc(NAMA_BAGIAN)} — basis data</h2><ul>${kat}<li><a href="/opt/tanaman/">OPT per tanaman</a><ul>${tanaman}</ul></li></ul>`;
}
