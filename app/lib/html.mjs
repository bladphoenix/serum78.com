// Templat HTML aman: setiap interpolasi di-escape kecuali dibungkus raw().
//   html`<p>${namaPengguna}</p>`         → aman
//   html`<div>${raw(potonganTepercaya)}</div>`
// Hasil html`` sendiri bertipe Raw sehingga bisa disarangkan tanpa escape ganda.

export class Raw {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}

/** Tandai string sebagai HTML tepercaya (JANGAN dipakai untuk masukan pengguna). */
export function raw(s) {
  return s instanceof Raw ? s : new Raw(s === null || s === undefined ? '' : String(s));
}

const PETA_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };

/** Escape untuk konten teks dan nilai atribut (dalam tanda kutip). */
export function esc(v) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/[&<>"'`]/g, (c) => PETA_ESC[c]);
}

function render(v) {
  if (v === null || v === undefined || v === false) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  return esc(v);
}

export function html(strings, ...vals) {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += render(vals[i]) + strings[i + 1];
  return new Raw(out);
}

/** Gabungkan daftar potongan (Raw/teks) dengan pemisah tepercaya. */
export function gabung(list, pemisah = '') {
  return new Raw(list.map(render).join(pemisah));
}

// ------------------------------------------------------------------ format tampilan (id-ID)

const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** "2026-11-19" atau ISO lengkap → "19 Nov 2026". */
export function tglPendek(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return '–';
  return `${Number(m[3])} ${BULAN_PENDEK[Number(m[2]) - 1]} ${m[1]}`;
}

export function tglPanjang(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return '–';
  return `${Number(m[3])} ${BULAN_PANJANG[Number(m[2]) - 1]} ${m[1]}`;
}

/** Tanggal hari ini menurut WIB (UTC+7) dalam format YYYY-MM-DD — bawaan isian tanggal. */
export function hariIniWib() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

/** Waktu ISO UTC → "19 Nov 2026 14.05" (WIB, UTC+7). */
export function waktuWib(iso) {
  if (!iso) return '–';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '–';
  const w = new Date(d.getTime() + 7 * 3600 * 1000);
  const jam = String(w.getUTCHours()).padStart(2, '0');
  const mnt = String(w.getUTCMinutes()).padStart(2, '0');
  return `${w.getUTCDate()} ${BULAN_PENDEK[w.getUTCMonth()]} ${w.getUTCFullYear()} ${jam}.${mnt} WIB`;
}

const nfCache = new Map();
function nf(maks, min) {
  const key = maks + ':' + min;
  let f = nfCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat('id-ID', { maximumFractionDigits: maks, minimumFractionDigits: min });
    nfCache.set(key, f);
  }
  return f;
}

/** Angka gaya Indonesia. `maks` desimal maksimum (bawaan adaptif). */
export function angka(n, maks, min = 0) {
  if (n === null || n === undefined || n === '' || !Number.isFinite(Number(n))) return '–';
  const x = Math.abs(Number(n));
  let d = maks;
  if (d === undefined) d = x >= 100 ? 0 : x >= 10 ? 1 : x >= 1 ? 2 : x === 0 ? 0 : 3;
  return nf(d, Math.min(min, d)).format(Number(n));
}

export function rupiah(n) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '–';
  const v = Math.round(Number(n));
  return (v < 0 ? '−Rp' : 'Rp') + nf(0, 0).format(Math.abs(v));
}

/** Luas m² → teks ringkas "2.500 m² (0,25 ha)". */
export function luas(m2) {
  if (m2 === null || m2 === undefined || !Number.isFinite(Number(m2))) return '–';
  const v = Number(m2);
  if (v >= 1000) return `${angka(v, 0)} m² (${angka(v / 10000, v >= 100000 ? 1 : 3)} ha)`;
  return `${angka(v, 2)} m²`;
}

/** Nilai angka untuk diisi ulang ke input (koma desimal, tanpa pemisah ribuan). */
export function nilaiInput(n, maks = 6) {
  if (n === null || n === undefined || n === '' || !Number.isFinite(Number(n))) return '';
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: maks, useGrouping: false }).format(Number(n));
}

/** Rupiah untuk input: "1.500.000" (dapat dibaca ulang oleh parseAngka). */
export function nilaiInputRupiah(n) {
  if (n === null || n === undefined || n === '' || !Number.isFinite(Number(n))) return '';
  return nf(0, 0).format(Math.round(Number(n)));
}

/** Koordinat untuk input: titik desimal, 6 angka di belakang koma. */
export function nilaiKoordinat(n) {
  if (n === null || n === undefined || n === '' || !Number.isFinite(Number(n))) return '';
  return String(Math.round(Number(n) * 1e6) / 1e6);
}

/** Potong teks panjang untuk tampilan ringkas. */
export function potong(s, n = 80) {
  const t = String(s ?? '');
  return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t;
}
