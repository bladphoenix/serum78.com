// index.js — titik masuk kalkulator Serum78. Dimuat build sebagai <script type="module"> pada
// halaman yang berisi [data-widget="kalkulator"]. Modul dimuat lewat peta impor literal
// (build menambahkan ?v=versi pada string impor relatif — jangan merakit nama berkas dinamis).
import { HALAMAN_KALKULATOR } from './preset.js?v=bd4a9823a3';

const MOD = {
  'kebutuhan-tanam': () => import('./kebutuhan-tanam.js?v=bd4a9823a3'),
  'populasi-tanaman': () => import('./populasi-tanaman.js?v=bd4a9823a3'),
  'jadwal-tanam': () => import('./jadwal-tanam.js?v=bd4a9823a3'),
  'kebutuhan-air': () => import('./kebutuhan-air.js?v=bd4a9823a3'),
  'dosis-pupuk': () => import('./dosis-pupuk.js?v=bd4a9823a3'),
  'kebutuhan-kapur': () => import('./kebutuhan-kapur.js?v=bd4a9823a3'),
  'kompos-cn': () => import('./kompos-cn.js?v=bd4a9823a3'),
  'larutan-semprot': () => import('./larutan-semprot.js?v=bd4a9823a3'),
  'ubinan': () => import('./ubinan.js?v=bd4a9823a3'),
  'kadar-air': () => import('./kadar-air.js?v=bd4a9823a3'),
  'usaha-tani': () => import('./usaha-tani.js?v=bd4a9823a3'),
  'bibit-pohon': () => import('./bibit-pohon.js?v=bd4a9823a3'),
  'volume-kayu': () => import('./volume-kayu.js?v=bd4a9823a3'),
  'konversi-luas': () => import('./konversi-luas.js?v=bd4a9823a3'),
  'status-kesuburan': () => import('./status-kesuburan.js?v=bd4a9823a3'),
  'intensitas-serangan': () => import('./intensitas-serangan.js?v=bd4a9823a3')
};

function pesan(el, teks) {
  const p = document.createElement('p');
  p.className = 'noscript-note';
  p.textContent = teks;
  el.replaceChildren(p);
}

function halamanSendiri(id) {
  const p = location.pathname.replace(/index\.html$/, '');
  // Slug halaman bisa berbeda dengan id modul (mis. status-kesuburan → /kalkulator/status-kesuburan-tanah/).
  const s = Object.prototype.hasOwnProperty.call(HALAMAN_KALKULATOR, id) ? HALAMAN_KALKULATOR[id] : id;
  return p === `/kalkulator/${s}/` || p === `/kalkulator/${s}`;
}

for (const el of document.querySelectorAll('[data-widget="kalkulator"]')) {
  if (el.dataset.dimuat) continue;
  el.dataset.dimuat = '1';
  const id = el.dataset.kalkulator || '';
  const muat = Object.prototype.hasOwnProperty.call(MOD, id) ? MOD[id] : null;
  if (!muat) {
    pesan(el, `Kalkulator "${id}" tidak dikenal.`);
    continue;
  }
  el.setAttribute('aria-busy', 'true');
  const params = halamanSendiri(id) ? new URLSearchParams(location.search) : new URLSearchParams();
  Promise.resolve()
    .then(() => muat())
    .then((m) => m.mount(el, { preset: el.dataset.preset || '', params }))
    .catch((err) => {
      console.error('Kalkulator gagal dimuat:', err);
      pesan(el, 'Kalkulator gagal dimuat. Muat ulang halaman atau coba lagi nanti.');
    })
    .finally(() => el.removeAttribute('aria-busy'));
}
