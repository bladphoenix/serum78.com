// core.js — utilitas DOM bersama kalkulator Serum78 (tanpa pustaka luar, aman CSP:
// tanpa innerHTML untuk teks pengguna, tanpa gaya inline; tata letak memakai kelas CSS).
import { parseAngka, fmt } from '../agro.js?v=bd4a9823a3';
import { parseRentang } from './rumus.js?v=bd4a9823a3';
import { SATUAN_BAKU, PUPUK_CADANGAN, HALAMAN_KALKULATOR } from './preset.js?v=bd4a9823a3';

const SVGNS = 'http://www.w3.org/2000/svg';
let urut = 0;
export const uid = (p = 'k') => `kalk-${p}-${++urut}`;

function tambahAnak(el, anak) {
  for (const c of anak.flat(Infinity)) {
    if (c === null || c === undefined || c === false || c === '') continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

/** Buat elemen HTML. props: class, text, on {event: fn}, dataset, hidden, value, checked, selected, disabled, atribut lain. */
export function h(tag, props, ...anak) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'hidden') el.hidden = true;
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'selected' || k === 'disabled') el[k] = true;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  tambahAnak(el, anak);
  return el;
}

/** Buat elemen SVG (atribut SVG diizinkan CSP). */
export function s(tag, attrs, ...anak) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v !== undefined && v !== null) el.setAttribute(k, String(v));
  tambahAnak(el, anak);
  return el;
}

export function ikon(nama, cls = 'ico') {
  const svg = s('svg', { class: cls, 'aria-hidden': 'true', focusable: 'false' });
  svg.append(s('use', { href: `/assets/img/ikon.svg#i-${nama}` }));
  return svg;
}

export function debounce(fn, ms = 200) {
  let t;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  d.segera = (...a) => { clearTimeout(t); fn(...a); };
  return d;
}

// ------------------------------------------------------------------ format isian & URL
const nfIsian = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 6 });
/**
 * Angka → teks isian gaya Indonesia ("1.000", "12,5"); rentang → "2–3".
 * Teks (mis. dari parameter URL) dibaca dengan parseAngka agar "1.000" = seribu dan "2,5" = dua koma lima,
 * sama seperti bila diketik di kolom isian.
 */
export function fmtIsian(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Array.isArray(v)) {
    const a = fmtIsian(v[0]);
    const b = fmtIsian(v.length > 1 ? v[1] : v[0]);
    return a === b ? a : `${a}–${b}`;
  }
  const n = typeof v === 'number' ? v : parseAngka(v);
  return Number.isFinite(n) ? nfIsian.format(n) : String(v);
}
/** Angka → nilai parameter URL (koma desimal, tanpa pemisah ribuan) agar terbaca ulang oleh parseAngka. */
export function fmtUrl(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Array.isArray(v)) {
    const a = fmtUrl(v[0]);
    const b = fmtUrl(v.length > 1 ? v[1] : v[0]);
    return a === b ? a : `${a}-${b}`;
  }
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  return String(Math.round(n * 1e6) / 1e6).replace('.', ',');
}

export function hariIniIso() {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

// ------------------------------------------------------------------ bidang isian
function bungkus({ label, hint, id, kontrol, lebar }) {
  // hint: teks petunjuk; string kosong ('') = siapkan wadah petunjuk tersembunyi yang diisi kemudian lewat setHint().
  const adaHint = typeof hint === 'string';
  const hintId = adaHint ? `${id}-hint` : null;
  const errId = `${id}-err`;
  const lab = h('label', { for: id, text: label });
  const hintEl = adaHint ? h('p', { class: 'hint', id: hintId, text: hint, hidden: !hint }) : null;
  const err = h('p', { class: 'error', id: errId, hidden: true });
  const el = h('div', { class: `field${lebar ? ' field-lebar' : ''}` }, lab, kontrol, hintEl, err);
  return { el, lab, hintEl, err, hintId, errId };
}

function setHintEl(w, t) {
  if (!w.hintEl) return;
  w.hintEl.textContent = t || '';
  w.hintEl.hidden = !t;
}

function pasangGalat(input, w) {
  const desc = () => [w.hintEl && !w.hintEl.hidden ? w.hintId : null, w.err.hidden ? null : w.errId].filter(Boolean).join(' ');
  const d0 = desc();
  if (d0) input.setAttribute('aria-describedby', d0);
  return (pesan) => {
    w.err.textContent = pesan || '';
    w.err.hidden = !pesan;
    if (pesan) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    const d = desc();
    if (d) input.setAttribute('aria-describedby', d); else input.removeAttribute('aria-describedby');
  };
}

function opsiEl(o, nilai) {
  return h('option', { value: o.value, text: o.label, selected: String(o.value) === String(nilai), disabled: o.disabled });
}
/** Isi <select> dengan opsi [{ value, label }] atau grup [{ grup, opsi: [...] }]. */
export function isiOpsi(select, opsi, nilai) {
  select.replaceChildren();
  for (const o of opsi || []) {
    if (o && o.grup) select.append(h('optgroup', { label: o.grup }, (o.opsi || []).map((x) => opsiEl(x, nilai))));
    else if (o) select.append(opsiEl(o, nilai));
  }
  if (nilai !== undefined && nilai !== null && [...select.options].some((x) => x.value === String(nilai))) select.value = String(nilai);
}

function cekBatas(n, o) {
  if (o.bulat && !Number.isInteger(n)) return 'Isi bilangan bulat.';
  if (o.lebihDari !== undefined && !(n > o.lebihDari)) return `Harus lebih dari ${fmt(o.lebihDari)}.`;
  if (o.min !== undefined && n < o.min) return `Minimal ${fmt(o.min)}.`;
  if (o.max !== undefined && n > o.max) return `Maksimal ${fmt(o.max)}.`;
  return '';
}

/**
 * Bidang angka: <input type="text" inputmode="decimal"> + parseAngka.
 * o: { label, nilai, hint, satuan (teks), unitOpsi, unitNilai, unitLabel, min, max, lebihDari, wajib, bulat, placeholder }
 */
export function angka(o) {
  const id = o.id || uid('f');
  const input = h('input', { type: 'text', id, inputmode: o.bulat ? 'numeric' : 'decimal', autocomplete: 'off', spellcheck: 'false', placeholder: o.placeholder, value: fmtIsian(o.nilai) });
  let unit = null;
  let kontrol = input;
  if (o.unitOpsi) {
    unit = h('select', { 'aria-label': o.unitLabel || `Satuan ${String(o.label).toLowerCase()}` });
    isiOpsi(unit, o.unitOpsi, o.unitNilai);
    kontrol = h('div', { class: 'input-unit' }, input, unit);
  } else if (o.satuan) {
    kontrol = h('div', { class: 'input-unit' }, input, h('span', { class: 'unit', text: o.satuan }));
  }
  const w = bungkus({ label: o.label, hint: o.hint, id, kontrol, lebar: o.lebar });
  const galat = pasangGalat(input, w);
  const wajib = o.wajib !== false;
  return {
    el: w.el, input, unit, hintEl: w.hintEl,
    baca() {
      const raw = input.value.trim();
      if (!raw) { const m = wajib ? 'Wajib diisi.' : ''; galat(m); return { ok: !wajib, nilai: null }; }
      const n = parseAngka(raw);
      if (!Number.isFinite(n)) { galat('Isi dengan angka, misalnya 12,5.'); return { ok: false, nilai: null }; }
      const m = cekBatas(n, o);
      galat(m);
      return { ok: !m, nilai: m ? null : n };
    },
    set(v) { input.value = fmtIsian(v); galat(''); },
    setHint(t) { setHintEl(w, t); galat(w.err.hidden ? '' : w.err.textContent); },
    satuan() { return unit ? unit.value : null; },
    setSatuan(v) { if (unit && [...unit.options].some((x) => x.value === String(v))) unit.value = String(v); },
    galat
  };
}

/** Bidang rentang: "2" atau "2–3" → [min, max]. */
export function bidangRentang(o) {
  const id = o.id || uid('r');
  const input = h('input', { type: 'text', id, inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', placeholder: o.placeholder, value: fmtIsian(o.nilai) });
  const kontrol = o.satuan ? h('div', { class: 'input-unit' }, input, h('span', { class: 'unit', text: o.satuan })) : input;
  const w = bungkus({ label: o.label, hint: o.hint, id, kontrol });
  const galat = pasangGalat(input, w);
  const wajib = o.wajib !== false;
  return {
    el: w.el, input,
    baca() {
      const raw = input.value.trim();
      if (!raw) { const m = wajib ? 'Wajib diisi.' : ''; galat(m); return { ok: !wajib, nilai: null }; }
      const r = parseRentang(raw);
      if (!r) { galat('Isi angka atau rentang, misalnya 2 atau 2–3.'); return { ok: false, nilai: null }; }
      const m = cekBatas(r[0], o) || cekBatas(r[1], o);
      galat(m);
      return { ok: !m, nilai: m ? null : r };
    },
    set(v) { input.value = fmtIsian(v); galat(''); },
    galat
  };
}

/** Bidang teks bebas. */
export function bidangTeks(o) {
  const id = o.id || uid('t');
  const input = h('input', { type: 'text', id, autocomplete: 'off', placeholder: o.placeholder, value: o.nilai ?? '' });
  const w = bungkus({ label: o.label, hint: o.hint, id, kontrol: input, lebar: o.lebar });
  const galat = pasangGalat(input, w);
  return { el: w.el, input, nilai: () => input.value.trim(), set(v) { input.value = v ?? ''; }, galat };
}

/** Pilihan <select>. */
export function pilih(o) {
  const id = o.id || uid('p');
  const select = h('select', { id });
  isiOpsi(select, o.opsi, o.nilai);
  const w = bungkus({ label: o.label, hint: o.hint, id, kontrol: select, lebar: o.lebar });
  if (w.hintEl && !w.hintEl.hidden) select.setAttribute('aria-describedby', w.hintId);
  return {
    el: w.el, select, hintEl: w.hintEl,
    nilai: () => select.value,
    set(v) { if ([...select.options].some((x) => x.value === String(v))) select.value = String(v); },
    isi(opsi, nilai) { isiOpsi(select, opsi, nilai); },
    setHint(t) {
      setHintEl(w, t);
      if (w.hintEl && !w.hintEl.hidden) select.setAttribute('aria-describedby', w.hintId); else select.removeAttribute('aria-describedby');
    }
  };
}

/** Isian tanggal (YYYY-MM-DD). */
export function bidangTanggal(o) {
  const id = o.id || uid('d');
  const input = h('input', { type: 'date', id, value: o.nilai || '' });
  const w = bungkus({ label: o.label, hint: o.hint, id, kontrol: input });
  const galat = pasangGalat(input, w);
  return { el: w.el, input, nilai: () => input.value, set(v) { input.value = v || ''; }, galat };
}

/** Kotak centang. */
export function centang(o) {
  const id = o.id || uid('c');
  const input = h('input', { type: 'checkbox', id, checked: !!o.nilai });
  const el = h('div', { class: 'field' }, h('label', { class: 'check', for: id }, input, h('span', { text: o.label })), o.hint ? h('p', { class: 'hint', text: o.hint }) : null);
  return { el, input, nilai: () => input.checked, set(v) { input.checked = !!v; } };
}

/** Pilihan mode berbentuk tombol radio (segmen). */
export function segmen(o) {
  const nama = uid('seg');
  const fs = h('fieldset', { class: 'calc-seg' }, h('legend', { text: o.label }));
  const wadah = h('div', { class: 'seg' });
  const radio = [];
  for (const x of o.opsi) {
    const r = h('input', { type: 'radio', name: nama, value: x.value, checked: String(x.value) === String(o.nilai) });
    radio.push(r);
    wadah.append(h('label', { class: 'seg-item' }, r, h('span', { text: x.label })));
  }
  fs.append(wadah);
  const tandai = () => radio.forEach((r) => r.parentElement.classList.toggle('aktif', r.checked));
  fs.addEventListener('change', tandai);
  tandai();
  return {
    el: fs,
    nilai: () => (radio.find((r) => r.checked) || radio[0]).value,
    set(v) { radio.forEach((r) => { r.checked = r.value === String(v); }); tandai(); }
  };
}

/**
 * Daftar baris yang bisa ditambah/dihapus. buat(data) → { els: [Node], ...lainnya } untuk isi satu baris.
 * Perubahan (tambah/hapus) memicu event "input" yang naik ke formulir.
 */
export function barisDinamis({ maks = 10, min = 1, buat, labelTambah = 'Tambah baris', judulBaris = (i) => `Baris ${i + 1}` }) {
  const wadah = h('div', { class: 'calc-rows' });
  const items = [];
  const tambahBtn = tombol(labelTambah, { kelas: 'btn btn-sm btn-secondary' });
  const segar = () => {
    items.forEach((it, i) => {
      it.judul.textContent = judulBaris(i);
      it.hapus.disabled = items.length <= min;
      it.hapus.setAttribute('aria-label', `Hapus ${judulBaris(i).toLowerCase()}`);
    });
    tambahBtn.disabled = items.length >= maks;
  };
  const ubah = () => wadah.dispatchEvent(new Event('input', { bubbles: true }));
  const tambah = (data) => {
    if (items.length >= maks) return null;
    const judul = h('span', {});
    const hapus = h('button', { type: 'button', class: 'btn btn-sm btn-ghost', text: 'Hapus' });
    const isi = buat(data || {});
    const row = h('div', { class: 'calc-row' }, h('div', { class: 'calc-row-head' }, judul, hapus), ...isi.els);
    const it = { ...isi, row, judul, hapus };
    hapus.addEventListener('click', () => {
      if (items.length <= min) return;
      items.splice(items.indexOf(it), 1);
      row.remove();
      segar();
      ubah();
    });
    items.push(it);
    wadah.append(row);
    segar();
    return it;
  };
  tambahBtn.addEventListener('click', () => { const it = tambah(); ubah(); if (it && it.fokus) it.fokus(); });
  return { el: h('div', { class: 'calc-rows-wrap' }, wadah, h('div', { class: 'btn-row' }, tambahBtn)), items, tambah, segar };
}

export const grid = (...anak) => h('div', { class: 'calc-grid' }, ...anak);
export const kelompok = (judul, ...anak) => h('fieldset', { class: 'calc-fieldset' }, h('legend', { text: judul }), ...anak);

/** Bidang luas: angka + satuan dari satuan.json (label pendek). */
export function bidangLuas(o, daftarSatuan) {
  const opsi = (daftarSatuan || SATUAN_BAKU).map((x) => ({ value: x.kode, label: labelSatuanPendek(x) }));
  const f = angka({ ...o, unitOpsi: opsi, unitNilai: o.satuanNilai || 'm2', unitLabel: 'Satuan luas', lebihDari: 0 });
  f.m2 = () => {
    const r = f.baca();
    if (!r.ok || r.nilai === null) return null;
    const sat = (daftarSatuan || SATUAN_BAKU).find((x) => x.kode === f.satuan());
    return sat ? r.nilai * sat.m2 : null;
  };
  return f;
}

export function labelSatuanPendek(x) {
  return ({ m2: 'm²', km2: 'km²' })[x.kode] || x.kode;
}

// ------------------------------------------------------------------ kerangka widget
/** Kerangka: kepala, formulir (disembunyikan saat cetak), hasil aria-live, tombol aksi, catatan. */
export function kerangka(el, { judul, ringkas, ikon: nama = 'kalkulator' }) {
  const idJudul = uid('judul');
  el.replaceChildren();
  const form = h('form', { class: 'calc-form', novalidate: true, autocomplete: 'off', 'aria-label': `Isian ${judul}` });
  form.addEventListener('submit', (e) => e.preventDefault());
  const hasil = h('div', { class: 'calc-result', 'aria-live': 'polite' }, h('p', { class: 'muted', text: 'Memuat data…' }));
  const aksi = h('div', { class: 'btn-row calc-actions' });
  const status = h('p', { class: 'calc-status', role: 'status' });
  const catatan = h('div', { class: 'calc-note' });
  const sec = h('section', { class: 'calc', 'aria-labelledby': idJudul },
    h('div', { class: 'calc-head' }, h('span', { class: 'ico-box gold' }, ikon(nama, '')),
      h('div', {}, h('h2', { id: idJudul, text: judul }), ringkas ? h('p', { class: 'calc-sub', text: ringkas }) : null)),
    h('div', { class: 'calc-body' }, form, hasil, aksi, status, catatan));
  el.append(sec);
  return { sec, form, hasil, aksi, status, catatan };
}

/** Pasang hitung ulang otomatis (debounce 200 ms) pada perubahan isian. */
export function pantau(form, fn, ms = 200) {
  const d = debounce(fn, ms);
  form.addEventListener('input', () => d());
  form.addEventListener('change', () => d());
  return d;
}

// ------------------------------------------------------------------ hasil
export function stat({ nilai, satuan, label, nada }) {
  return h('div', { class: `stat${nada ? ` ${nada}` : ''}` },
    h('span', { class: 'stat-value', text: nilai }),
    satuan ? h('span', { class: 'stat-unit', text: satuan }) : null,
    label ? h('span', { class: 'stat-label', text: label }) : null);
}
export const statGrid = (items) => h('div', { class: 'stat-grid' }, items.filter(Boolean).map(stat));

/** Tabel: kepala [teks], baris [[sel]], angka [indeks kolom angka], kaki [sel]. Kolom pertama = th scope=row. */
export function tabel({ judul, kepala, baris, angka: kolAngka = [], kaki, kelas = 'table-compact' }) {
  const num = (i) => kolAngka.includes(i);
  const isi = (c) => (c instanceof Node ? c : document.createTextNode(c === null || c === undefined ? '–' : String(c)));
  const t = h('table', { class: kelas },
    judul ? h('caption', { text: judul }) : null,
    h('thead', {}, h('tr', {}, kepala.map((k, i) => h('th', { scope: 'col', class: num(i) ? 'num' : null }, isi(k))))),
    h('tbody', {}, baris.map((r) => h('tr', {}, r.map((c, i) => (i === 0 ? h('th', { scope: 'row' }, isi(c)) : h('td', { class: num(i) ? 'num' : null }, isi(c))))))),
    kaki ? h('tfoot', {}, h('tr', {}, kaki.map((c, i) => (i === 0 ? h('th', { scope: 'row' }, isi(c)) : h('td', { class: num(i) ? 'num' : null }, isi(c)))))) : null);
  return h('div', { class: 'table-wrap' }, t);
}

export const judulHasil = (t) => h('h3', { text: t });
export const para = (t, kelas) => h('p', { class: kelas || null, text: t });
export function daftar(items, kelas) {
  return h('ul', { class: kelas || null }, items.filter(Boolean).map((x) => h('li', {}, x instanceof Node ? x : String(x))));
}
export function callout(jenis, judul, ...isi) {
  return h('div', { class: `callout ${jenis}` }, judul ? h('p', { class: 'callout-title', text: judul }) : null,
    isi.filter(Boolean).map((x) => (x instanceof Node ? x : h('p', { text: String(x) }))));
}
export function ringkasMasukan(bagian) {
  return h('p', { class: 'calc-summary' }, h('strong', { text: 'Dihitung untuk: ' }), bagian.filter(Boolean).join(' · '));
}
export function langkahHitung(baris, judul = 'Langkah hitungan') {
  return h('details', { class: 'calc-steps' }, h('summary', { text: judul }), h('ol', {}, baris.map((b) => h('li', { text: b }))));
}
export function tautan(href, teks) {
  return h('a', { href, text: teks });
}
export function pesanGalat(wadah, teks) {
  wadah.replaceChildren(callout('warn', 'Periksa isian', teks || 'Ada isian yang belum benar. Perbaiki kolom bertanda merah.'));
}

// ------------------------------------------------------------------ tombol & bagikan
export function tombol(teks, { nama, kelas = 'btn btn-sm btn-secondary', onClick, label } = {}) {
  const b = h('button', { type: 'button', class: kelas, 'aria-label': label }, nama ? ikon(nama) : null, h('span', { text: teks }));
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

/** Slug halaman /kalkulator/<slug>/ untuk id modul (sama dengan id kecuali tercantum di HALAMAN_KALKULATOR). */
export function slugHalaman(id) {
  return Object.prototype.hasOwnProperty.call(HALAMAN_KALKULATOR, id) ? HALAMAN_KALKULATOR[id] : id;
}

export function halamanSendiri(id) {
  const p = location.pathname.replace(/index\.html$/, '');
  const s = slugHalaman(id);
  return p === `/kalkulator/${s}/` || p === `/kalkulator/${s}`;
}

/** Tulis parameter ke URL (hanya di halaman kalkulator itu sendiri) dan kembalikan tautan bagikan absolut. */
export function tulisUrl(id, params) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  const qs = q.toString();
  if (halamanSendiri(id)) {
    try { history.replaceState(history.state, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`); } catch { /* abaikan */ }
  }
  return `${location.origin}/kalkulator/${slugHalaman(id)}/${qs ? `?${qs}` : ''}`;
}

export async function salinTeks(teks) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(teks); return true; }
  } catch { /* coba cara lama */ }
  try {
    const ta = h('textarea', { class: 'visually-hidden', readonly: true, 'aria-hidden': 'true' });
    ta.value = teks;
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

export function unduhBerkas(nama, isi, mime) {
  const blob = new Blob([isi], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: nama, class: 'visually-hidden' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Tombol standar: Salin tautan hasil + Cetak (+ ekstra). getUrl() mengembalikan tautan terbaru.
 */
export function pasangAksi(k, { getUrl, ekstra = [] }) {
  const lapor = (t) => { k.status.textContent = t; clearTimeout(lapor.t); lapor.t = setTimeout(() => { k.status.textContent = ''; }, 6000); };
  const salin = tombol('Salin tautan hasil', {
    nama: 'panah',
    onClick: async () => {
      const url = getUrl();
      const ok = await salinTeks(url);
      if (ok) lapor('Tautan hasil disalin. Tempelkan di pesan atau catatan Anda.');
      else {
        k.status.replaceChildren(h('span', { text: 'Salin tautan ini secara manual: ' }), h('input', { type: 'text', class: 'calc-url', readonly: true, value: url, 'aria-label': 'Tautan hasil' }));
      }
    }
  });
  const cetak = tombol('Cetak', { nama: 'buku', onClick: () => window.print() });
  k.aksi.replaceChildren(salin, cetak, ...ekstra);
  // Langkah hitungan ikut tercetak.
  window.addEventListener('beforeprint', () => { k.sec.querySelectorAll('details.calc-steps').forEach((d) => { d.open = true; }); });
  return { lapor };
}

/** Catatan sumber nilai bawaan (teks) di bawah widget. */
export function catatanSumber(k, judul, items) {
  k.catatan.replaceChildren(h('p', {}, h('strong', { text: `${judul}: ` }), items.filter(Boolean).join('; '), '.'));
}

// ------------------------------------------------------------------ data
const cache = new Map();
export function ambilJSON(url) {
  if (!cache.has(url)) {
    cache.set(url, fetch(url, { credentials: 'same-origin' }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }));
  }
  return cache.get(url);
}
async function ambilAman(url) {
  try { return await ambilJSON(url); } catch { return null; }
}
export async function muatKomoditas() {
  const d = await ambilAman('/data/komoditas.json');
  return Array.isArray(d) ? d.filter((k) => k && k.slug && k.nama && Array.isArray(k.pola_tanam)) : [];
}
export async function muatPohon() {
  const d = await ambilAman('/data/pohon.json');
  return Array.isArray(d) ? d.filter((p) => p && p.slug && p.nama && Array.isArray(p.jarak_tanam)) : [];
}
/** Pupuk dari data, dilengkapi cadangan bila slug dasar belum ada. → { daftar, peta } */
export async function muatPupuk() {
  const d = await ambilAman('/data/pupuk.json');
  const daftar = Array.isArray(d) ? d.filter((p) => p && p.slug && p.nama) : [];
  for (const c of PUPUK_CADANGAN) if (!daftar.some((p) => p.slug === c.slug)) daftar.push({ ...c, cadangan: true });
  daftar.sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  return { daftar, peta: Object.fromEntries(daftar.map((p) => [p.slug, p])) };
}
export async function muatSatuan() {
  const d = await ambilAman('/data/satuan.json');
  const luas = d && Array.isArray(d.luas) ? d.luas.filter((x) => x && x.kode && x.m2 > 0) : [];
  for (const b of SATUAN_BAKU) if (!luas.some((x) => x.kode === b.kode)) luas.push(b);
  return { luas, sumber: (d && d.sumber) || '' };
}
