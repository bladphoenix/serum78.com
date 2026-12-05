// peta.js — interaksi peta potensi (modul ES, tanpa dependensi). Lihat docs/SPEK-PETA-POTENSI.md §4 & §6.
//  1. Tooltip provinsi (a.prov di figure.peta): dekat penunjuk saat hover, dekat provinsi saat fokus keyboard,
//     Escape menutup. Tanpa JS, <title> di tiap provinsi tetap menjadi tooltip bawaan peramban.
//  2. Widget .petani-ringkas: agregat anonim pendataan petani dari data-src (/api/petani/ringkas,
//     format di docs/SPEK-PENDATAAN-PETANI.md §9), opsional data-provinsi="<slug>". API gagal, kosong, tidak sah,
//     atau tidak menjawab dalam 10 detik → "Belum ada data pendataan yang bisa ditampilkan."
// CSP: teks dimasukkan lewat textContent; posisi tooltip lewat CSSOM (el.style.left), bukan atribut style.
// teksWaktu() dan muatRingkas() diekspor untuk uji Node (build/test/peta.test.mjs).
import { fmt } from './agro.js?v=bd4a9823a3';

const SVGNS = 'http://www.w3.org/2000/svg';
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const PROV = 'figure.peta a.prov';

function buat(tag, kelas, teks) {
  const e = document.createElement(tag);
  if (kelas) e.className = kelas;
  if (teks !== undefined && teks !== null) e.textContent = String(teks);
  return e;
}

const provDari = (t) => (t && t.closest ? t.closest(PROV) : null);

// ---------------------------------------------------------------- tooltip
function initTooltip() {
  const semua = $$(PROV);
  if (!semua.length) return;
  // Tooltip ini menggantikan tooltip bawaan <title> (dikosongkan agar tidak tampil dua kali; nama tautan tetap dari aria-label).
  for (const a of semua) for (const t of $$('title', a)) t.textContent = '';

  const tip = buat('div', 'peta-tip');
  tip.id = 'peta-tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.append(tip);
  let aktif = null;
  let garis = null;

  const isi = (a) => {
    tip.replaceChildren(buat('strong', '', a.dataset.nama || ''));
    String(a.dataset.info || '').split(' · ').filter(Boolean).forEach((baris, i) => tip.append(buat('span', i === 0 ? 'utama' : '', baris)));
  };
  // x, y = koordinat dokumen; tooltip dibalik ke kiri/atas bila menabrak tepi layar.
  const letakkan = (x, y) => {
    tip.hidden = false;
    const de = document.documentElement;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const kiri = window.scrollX + 8;
    const kanan = window.scrollX + de.clientWidth - 8;
    const atas = window.scrollY + 8;
    const bawah = window.scrollY + de.clientHeight - 8;
    let left = x + 14;
    let top = y + 16;
    if (left + w > kanan) left = Math.max(kiri, x - w - 14);
    if (top + h > bawah) top = Math.max(atas, y - h - 12);
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  };
  const letakkanDiProvinsi = (a) => {
    const r = (a.querySelector('path') || a).getBoundingClientRect();
    letakkan(window.scrollX + r.left + r.width / 2, window.scrollY + r.top + r.height / 2);
  };
  const hapusGaris = () => { if (garis) { garis.remove(); garis = null; } };
  // Garis tepi digambar ulang di atas semua provinsi agar tidak tertutup tetangganya.
  const sorot = (a) => {
    hapusGaris();
    const p = a.querySelector('path');
    const svg = a.ownerSVGElement;
    if (!p || !svg) return;
    garis = document.createElementNS(SVGNS, 'path');
    garis.setAttribute('d', p.getAttribute('d') || '');
    garis.setAttribute('fill-rule', 'evenodd');
    garis.setAttribute('class', 'garis-aktif');
    garis.setAttribute('aria-hidden', 'true');
    svg.append(garis);
  };
  const lepasDeskripsi = (a) => { if (a && a.getAttribute('aria-describedby') === tip.id) a.removeAttribute('aria-describedby'); };
  const tampil = (a) => {
    if (aktif === a) return;
    lepasDeskripsi(aktif);
    aktif = a;
    isi(a);
    sorot(a);
  };
  const tutup = () => {
    lepasDeskripsi(aktif);
    aktif = null;
    tip.hidden = true;
    hapusGaris();
  };

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const a = provDari(e.target);
    if (!a) return;
    tampil(a);
    letakkan(e.pageX, e.pageY);
  });
  document.addEventListener('pointermove', (e) => {
    if (!aktif || e.pointerType === 'touch') return;
    if (provDari(e.target) === aktif) letakkan(e.pageX, e.pageY);
  });
  const tampilFokus = (a) => {
    tampil(a);
    a.setAttribute('aria-describedby', tip.id);
    letakkanDiProvinsi(a);
  };
  document.addEventListener('pointerout', (e) => {
    const a = provDari(e.target);
    if (!a || a !== aktif) return;
    if (e.relatedTarget && a.contains(e.relatedTarget)) return;
    // Penunjuk keluar: bila ada provinsi yang sedang difokus keyboard (provinsi ini atau provinsi lain yang
    // tadi "ditimpa" hover), tooltip kembali ke provinsi itu; selain itu ditutup.
    const fokus = provDari(document.activeElement);
    if (fokus) { tampilFokus(fokus); return; }
    tutup();
  });
  document.addEventListener('focusin', (e) => {
    const a = provDari(e.target);
    if (a) tampilFokus(a);
  });
  document.addEventListener('focusout', (e) => {
    const a = provDari(e.target);
    if (a && a === aktif) tutup();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && aktif) tutup();
  });
  window.addEventListener('resize', () => { if (aktif && document.activeElement === aktif) letakkanDiProvinsi(aktif); });
}

// ---------------------------------------------------------------- ringkasan pendataan petani
const KOSONG = 'Belum ada data pendataan yang bisa ditampilkan.';
const BATAS_WAKTU_MS = 10000;
const SLUG = /^[a-z0-9-]{1,64}$/;
const sahAngka = (v) => typeof v === 'number' && Number.isFinite(v);
const tulisAngka = (v, d = 0) => (sahAngka(v) ? fmt(v, d, 0) : '–');

function pesan(box, teks) {
  box.replaceChildren(buat('p', 'muted small', teks));
}

function kartuAngka(item) {
  const grid = buat('div', 'stat-grid');
  const stat = (nilai, unit, label, d = 0) => {
    const s = buat('div', 'stat');
    s.append(buat('span', 'stat-value', tulisAngka(nilai, d)), buat('span', 'stat-unit', unit), buat('span', 'stat-label', label));
    return s;
  };
  grid.append(stat(item.petani, 'petani', 'tercatat'), stat(item.lahan, 'bidang lahan', 'didata'), stat(item.luas_ha, 'ha', 'luas lahan', 1));
  return grid;
}

function daftarKlaster(klaster) {
  const ul = buat('ul', 'peta-legenda');
  const k = klaster || {};
  for (const [kunci, kelas, label] of [['A', 'k-a', 'Klaster A'], ['B', 'k-b', 'Klaster B'], ['C', 'k-c', 'Klaster C'], ['tanpa', 'k-na', 'Tanpa klaster']]) {
    const li = buat('li');
    const s = buat('span', `sampel ${kelas}`);
    s.setAttribute('aria-hidden', 'true');
    li.append(s, buat('span', '', `${label}: ${sahAngka(k[kunci]) ? `${tulisAngka(k[kunci])} petani` : '–'}`));
    ul.append(li);
  }
  return ul;
}

/**
 * Waktu ISO → "19 November 2026 pukul 17.00"; '' bila kosong atau tidak sah.
 * (Date#toLocaleString tidak melempar galat untuk tanggal tidak sah — ia mengembalikan "Invalid Date".)
 */
export function teksWaktu(iso) {
  if (typeof iso !== 'string' || !iso) return '';
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '';
  try {
    return t.toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' });
  } catch {
    return '';
  }
}

function catatanKaki(d, ambang) {
  const waktu = teksWaktu(d.diperbarui);
  return buat('p', 'small muted', `“–” = kurang dari ${ambang}, atau bisa dihitung dari angka lain, sehingga disembunyikan untuk menjaga privasi.${waktu ? ` Diperbarui ${waktu}.` : ''}`);
}

function tabelProvinsi(daftar) {
  const wrap = buat('div', 'table-wrap');
  const tbl = buat('table', 'table-compact');
  const cap = buat('caption', '', 'Pendataan per provinsi');
  const thead = buat('thead');
  const trh = buat('tr');
  [['Provinsi', ''], ['Petani', 'num'], ['Bidang', 'num'], ['Luas (ha)', 'num'], ['A', 'num'], ['B', 'num'], ['C', 'num'], ['Tanpa klaster', 'num']].forEach(([t, c]) => {
    const th = buat('th', c, t);
    th.scope = 'col';
    trh.append(th);
  });
  thead.append(trh);
  const tbody = buat('tbody');
  for (const p of daftar) {
    const tr = buat('tr');
    const th = buat('th');
    th.scope = 'row';
    if (SLUG.test(String(p.provinsi || ''))) {
      const a = buat('a', '', p.nama || p.provinsi);
      a.href = `/peta-potensi/provinsi/${p.provinsi}/`;
      th.append(a);
    } else th.textContent = p.nama || '–';
    tr.append(th);
    const k = p.klaster || {};
    for (const [v, d] of [[p.petani, 0], [p.lahan, 0], [p.luas_ha, 1], [k.A, 0], [k.B, 0], [k.C, 0], [k.tanpa, 0]]) tr.append(buat('td', 'num', tulisAngka(v, d)));
    tbody.append(tr);
  }
  tbl.append(cap, thead, tbody);
  wrap.append(tbl);
  return wrap;
}

/** Isi satu kotak .petani-ringkas dari API-nya (diekspor untuk uji; dipanggil initRingkasPetani). */
export async function muatRingkas(box) {
  const slug = SLUG.test(box.dataset.provinsi || '') ? box.dataset.provinsi : '';
  let url = box.dataset.src;
  if (!url) return pesan(box, KOSONG);
  if (slug) url += `${url.includes('?') ? '&' : '?'}provinsi=${encodeURIComponent(slug)}`;
  let d;
  // API yang menggantung tidak boleh membuat widget "Memuat…" selamanya.
  const henti = typeof AbortController === 'function' ? new AbortController() : null;
  const pewaktu = henti ? setTimeout(() => henti.abort(), BATAS_WAKTU_MS) : 0;
  try {
    const r = await fetch(url, { headers: { Accept: 'application/json' }, credentials: 'same-origin', signal: henti ? henti.signal : undefined });
    if (!r.ok) throw new Error(String(r.status));
    d = await r.json();
  } catch {
    return pesan(box, KOSONG);
  } finally {
    clearTimeout(pewaktu);
  }
  if (!d || typeof d !== 'object' || d.ok === false) return pesan(box, KOSONG);
  const ambang = sahAngka(d.ambang) ? d.ambang : 3;
  const daftar = (Array.isArray(d.provinsi) ? d.provinsi : []).filter((p) => p && typeof p === 'object');
  if (slug) {
    const p = daftar.find((x) => x.provinsi === slug);
    if (!p || !(p.petani > 0)) return pesan(box, KOSONG);
    return box.replaceChildren(kartuAngka(p), daftarKlaster(p.klaster), catatanKaki(d, ambang));
  }
  const n = d.nasional;
  if (!n || !(n.petani > 0)) return pesan(box, KOSONG);
  const isi = [kartuAngka(n), daftarKlaster(n.klaster)];
  if (daftar.length) isi.push(tabelProvinsi(daftar));
  isi.push(catatanKaki(d, ambang));
  box.replaceChildren(...isi);
}

function initRingkasPetani() {
  for (const box of $$('.petani-ringkas[data-src]')) muatRingkas(box);
}

// Hanya di peramban: modul ini juga diimpor uji Node (build/test/peta.test.mjs) untuk fungsi murninya.
if (typeof document !== 'undefined') {
  initTooltip();
  initRingkasPetani();
}
