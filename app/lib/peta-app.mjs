// Peta SVG aplikasi dari /data/peta-provinsi.json — tanpa JavaScript dan tanpa gaya sebaris (CSP).
// Provinsi diwarnai lewat kelas CSS (aplikasi.css); titik bidang lahan digambar sebagai subpath panjang-nol
// bertutup bulat dengan `vector-effect: non-scaling-stroke`, sehingga ukurannya tetap (≥ 8 px) di layar
// berapa pun lebarnya, dengan cincin warna permukaan 2 px di bawahnya.
import { html, raw, esc } from './html.mjs';

const r1 = (x) => Math.round(x * 10) / 10;

/** Proyeksi (lintang, bujur) → piksel peta: x = (bujur − lon0) × skala, y = (lat0 − lintang) × skala. */
export function proyeksikan(geo, lat, lng) {
  const { lon0, lat0, skala } = geo.proyeksi;
  return [(lng - lon0) * skala, (lat0 - lat) * skala];
}

/** Gabungan kotak [x0, y0, x1, y1]. */
export function gabungKotak(daftar) {
  const ada = daftar.filter((k) => Array.isArray(k) && k.length === 4 && k.every(Number.isFinite));
  if (!ada.length) return null;
  return [Math.min(...ada.map((k) => k[0])), Math.min(...ada.map((k) => k[1])), Math.max(...ada.map((k) => k[2])), Math.max(...ada.map((k) => k[3]))];
}

/** Perlebar kotak (25% bawaan) dengan ukuran minimum, dibatasi ke bingkai peta penuh. */
function perlebar(k, geo, { tambah = 0.25, minL = 160, minT = 100 } = {}) {
  let [x0, y0, x1, y1] = k;
  const l = Math.max(x1 - x0, 1);
  const t = Math.max(y1 - y0, 1);
  const dl = Math.max(l * tambah, (minL - l) / 2, 0);
  const dt = Math.max(t * tambah, (minT - t) / 2, 0);
  x0 -= dl; x1 += dl; y0 -= dt; y1 += dt;
  // Tidak perlu melampaui bingkai peta penuh.
  x0 = Math.max(x0, 0); y0 = Math.max(y0, 0); x1 = Math.min(x1, geo.lebar); y1 = Math.min(y1, geo.tinggi);
  if (x1 - x0 < 10 || y1 - y0 < 10) return [0, 0, geo.lebar, geo.tinggi];
  return [x0, y0, x1, y1];
}

const beririsan = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

/**
 * SVG peta.
 * geo      : DataSitus.petaProvinsi()
 * opsi.id  : awalan id unik (judul/deskripsi)
 * opsi.provinsi : Map(slug → { kelas, tautan?, label }) — provinsi lain digambar dengan `kelasLain`
 * opsi.titik    : [{ lat, lng, kelas: 'k-a'|'k-b'|'k-c'|'k-na', judul }]
 * opsi.fokus    : kotak [x0, y0, x1, y1] yang diperbesar, atau null = seluruh Indonesia
 * opsi.peran    : 'img' (peta statis) atau 'group' (berisi tautan provinsi)
 */
export function svgPeta(geo, { id, judul, deskripsi, provinsi = new Map(), kelasLain = 'pj-0', titik = [], fokus = null, peran = 'img' }) {
  const vb = fokus ? perlebar(fokus, geo) : [0, 0, geo.lebar, geo.tinggi];
  const bagian = [];
  for (const p of geo.provinsi) {
    if (!beririsan(p.bbox, vb)) continue;
    const info = provinsi.get(p.slug);
    const kelas = info ? info.kelas : kelasLain;
    if (info && info.tautan) {
      bagian.push(`<a class="prov ${esc(kelas)}" href="${esc(info.tautan)}" aria-label="${esc(info.label)}"><path d="${esc(p.d)}" fill-rule="evenodd"><title>${esc(info.label)}</title></path></a>`);
    } else {
      bagian.push(`<g class="prov ${esc(kelas)}"><path d="${esc(p.d)}" fill-rule="evenodd">${info && info.label ? `<title>${esc(info.label)}</title>` : ''}</path></g>`);
    }
  }
  const titikSvg = [];
  for (const t of titik) {
    if (!Number.isFinite(t.lat) || !Number.isFinite(t.lng)) continue;
    const [x, y] = proyeksikan(geo, t.lat, t.lng);
    const d = `M${r1(x)} ${r1(y)}h0`;
    titikSvg.push(`<g class="titik ${esc(t.kelas || 'k-na')}"><path class="titik-cincin" d="${d}" stroke-linecap="round" vector-effect="non-scaling-stroke"/><path class="titik-isi" d="${d}" stroke-linecap="round" vector-effect="non-scaling-stroke"/>${t.judul ? `<title>${esc(t.judul)}</title>` : ''}</g>`);
  }
  const viewBox = vb.map((v, i) => (i < 2 ? r1(v) : r1(v - vb[i - 2]))).join(' ');
  return html`<svg class="peta-svg" viewBox="${viewBox}" xmlns="http://www.w3.org/2000/svg" role="${peran}" aria-labelledby="${id}-judul ${id}-desk" focusable="false" preserveAspectRatio="xMidYMid meet">
<title id="${id}-judul">${judul}</title><desc id="${id}-desk">${deskripsi}</desc>
<g class="prov-semua">${raw(bagian.join(''))}</g>
${titikSvg.length ? html`<g class="titik-semua" aria-hidden="true">${raw(titikSvg.join(''))}</g>` : ''}
</svg>`;
}
