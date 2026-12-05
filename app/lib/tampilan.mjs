// Komponen tampilan aplikasi: tata letak (menu + isi), remah roti, flash, form, tabel, dll.
// Semua keluaran dibangun dengan html`` sehingga teks pengguna selalu di-escape.
import { html, raw, esc, gabung } from './html.mjs';
import { FIELD_CSRF } from './csrf.mjs';

export function ikon(nama, kelas = 'ico') {
  return raw(`<svg class="${esc(kelas)}" aria-hidden="true" focusable="false"><use href="/assets/img/ikon.svg#i-${esc(nama)}"></use></svg>`);
}

/** Atribut HTML dari objek (kunci berasal dari kode, nilai di-escape). */
export function atribut(obj) {
  const out = [];
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === false || v === null || v === undefined) continue;
    if (!/^[a-z][a-z0-9-]*$/i.test(k)) throw new Error('Nama atribut tidak valid: ' + k);
    out.push(v === true ? k : `${k}="${esc(v)}"`);
  }
  return raw(out.join(' '));
}

// ------------------------------------------------------------------ tata letak

export function remah(items) {
  if (!items || !items.length) return html``;
  return html`<nav class="breadcrumb" aria-label="Remah roti"><ol>${items.map((it, i) => (i < items.length - 1 && it.url
    ? html`<li><a href="${it.url}">${it.nama}</a></li>`
    : html`<li><span aria-current="page">${it.nama}</span></li>`))}</ol></nav>`;
}

export function kotakFlash(flash) {
  if (!flash || !flash.m) return html``;
  const kelas = { ok: 'flash flash-ok', error: 'flash flash-error', warn: 'flash flash-warn', info: 'flash' }[flash.t] || 'flash';
  const peran = flash.t === 'error' ? 'alert' : 'status';
  return html`<div class="${kelas}" role="${peran}">${flash.m}</div>`;
}

const MENU = [
  { kunci: 'dasbor', url: '/aplikasi/', teks: 'Dasbor', ikon: 'aplikasi' },
  { kunci: 'lahan', url: '/aplikasi/lahan', teks: 'Lahan', ikon: 'luas' },
  { kunci: 'musim', url: '/aplikasi/musim', teks: 'Musim tanam', ikon: 'kalender' },
  { kunci: 'petani', url: '/aplikasi/petani', teks: 'Data Petani', ikon: 'petani' },
  { kunci: 'laporan', url: '/aplikasi/laporan', teks: 'Laporan', ikon: 'data' },
  { kunci: 'ekspor', url: '/aplikasi/ekspor', teks: 'Ekspor data', ikon: 'unduh' },
  { kunci: 'akun', url: '/aplikasi/akun', teks: 'Akun', ikon: 'pengguna' },
  { kunci: 'bantuan', url: '/aplikasi/bantuan', teks: 'Bantuan', ikon: 'info' }
];

const MENU_TAMU = [
  { kunci: 'pengantar', url: '/aplikasi/', teks: 'Tentang', ikon: 'aplikasi' },
  { kunci: 'masuk', url: '/aplikasi/masuk', teks: 'Masuk', ikon: 'pengguna' },
  { kunci: 'daftar', url: '/aplikasi/daftar', teks: 'Daftar', ikon: 'cek' },
  { kunci: 'bantuan', url: '/aplikasi/bantuan', teks: 'Bantuan', ikon: 'info' }
];

export function navAplikasi(c, aktif) {
  const p = c.pengguna;
  const daftar = p ? [...MENU] : MENU_TAMU;
  if (p && p.admin) daftar.push({ kunci: 'admin', url: '/aplikasi/admin', teks: 'Admin', ikon: 'cek' });
  const item = daftar.map((m) => html`<li><a href="${m.url}"${m.kunci === aktif ? raw(' aria-current="page"') : ''}>${ikon(m.ikon)}<span>${m.teks}</span></a></li>`);
  const keluar = p ? html`<li class="nav-keluar"><form method="post" action="/aplikasi/keluar"><input type="hidden" name="${FIELD_CSRF}" value="${c.csrf}"><button type="submit" class="nav-tombol">${ikon('tutup')}<span>Keluar</span></button></form></li>` : '';
  const siapa = p ? html`<p class="nav-siapa"><span class="user-pill">${ikon('pengguna')}<span>${p.nama}</span></span></p>` : '';
  return html`<nav class="app-nav" aria-label="Menu aplikasi">${siapa}<ul>${item}${keluar}</ul></nav>`;
}

/**
 * Bingkai halaman aplikasi (isi %%MAIN%%):
 *   <div class="wrap app-layout"><nav class="app-nav">…</nav><div class="app-main">remah, h1, flash, isi</div></div>
 */
export function bingkaiAplikasi(c, { judul, aktif, remahRoti, isi, aksi, pengantar }) {
  return html`<div class="wrap app-layout">
${navAplikasi(c, aktif)}
<div class="app-main">
${remah(remahRoti)}
<div class="app-toolbar"><h1>${judul}</h1>${aksi ? html`<div class="btn-row">${aksi}</div>` : ''}</div>
${pengantar ? html`<p class="lead">${pengantar}</p>` : ''}
${c.pengguna && c.pengguna.wajibGantiSandi && aktif !== 'akun' ? html`<div class="flash flash-warn" role="status">Anda masuk dengan sandi sementara. <a href="/aplikasi/akun#ganti-sandi">Ganti sandi sekarang</a>.</div>` : ''}
${kotakFlash(c.flash)}
${isi}
</div>
</div>`;
}

/** Bingkai kotak sempit untuk masuk/daftar. */
export function bingkaiAuth(c, { judul, remahRoti, isi }) {
  return html`<div class="wrap"><div class="auth-box">
${remah(remahRoti)}
<h1>${judul}</h1>
${kotakFlash(c.flash)}
${isi}
</div></div>`;
}

// ------------------------------------------------------------------ komponen

export function lencana(teks, warna = '') {
  return html`<span class="badge${warna ? ' ' + warna : ''}">${teks}</span>`;
}

export function kosong(teks, tombol) {
  return html`<div class="empty"><p>${teks}</p>${tombol ? html`<div class="btn-row tengah">${tombol}</div>` : ''}</div>`;
}

/** dl.kv dari pasangan [label, nilai(Raw/teks)] — baris bernilai kosong dilewati. */
export function kv(pasangan) {
  const isi = pasangan.filter((p) => p && p[1] !== null && p[1] !== undefined && p[1] !== '' && p[1] !== '–');
  if (!isi.length) return html``;
  return html`<dl class="kv">${isi.map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl>`;
}

export function faktaGrid(pasangan) {
  const isi = pasangan.filter((p) => p && p[1] !== null && p[1] !== undefined && p[1] !== '' && p[1] !== '–');
  if (!isi.length) return html``;
  return html`<dl class="fact-grid">${isi.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>`;
}

export function kotakStat({ nilai, satuan = '', label = '', warna = '' }) {
  return html`<div class="stat${warna ? ' ' + warna : ''}"><span class="stat-value">${nilai}</span>${satuan ? html`<span class="stat-unit">${satuan}</span>` : ''}<span class="stat-label">${label}</span></div>`;
}

/**
 * Tabel data. kolom: [{ label, num? }] ; baris: [[sel, …]] (sel = teks/Raw).
 * Sel pertama tiap baris dijadikan <th scope="row"> bila opsi.kepalaBaris.
 */
export function tabel({ kolom, baris, caption, kelas = 'data-table', kepalaBaris = false, kaki, responsif = false }) {
  if (!baris.length) return html``;
  // Mode responsif: di layar sempit tiap baris tampil sebagai kartu; label kolom diambil dari data-label.
  const labelTeks = kolom.map((k) => String(k.label ?? '').replace(/<[^>]+>/g, '').trim());
  const atributSel = (i) => {
    const a = {};
    if (kolom[i] && kolom[i].num) a.class = 'num';
    if (responsif) a['data-label'] = labelTeks[i] || '';
    return Object.keys(a).length ? raw(' ' + atribut(a)) : '';
  };
  const th = kolom.map((k) => html`<th scope="col"${k.num ? raw(' class="num"') : ''}>${k.label}</th>`);
  // Dalam mode responsif isi sel dibungkus <span> agar tetap satu blok (mis. teks + <br> + keterangan).
  const isiSel = (s) => (responsif && s !== '' && s !== null && s !== undefined ? html`<span class="sel">${s}</span>` : s);
  const tr = baris.map((b) => html`<tr>${b.map((s, i) => (i === 0 && kepalaBaris
    ? html`<th scope="row">${s}</th>`
    : html`<td${atributSel(i)}>${isiSel(s)}</td>`))}</tr>`);
  const tf = kaki ? html`<tfoot><tr>${kaki.map((s, i) => html`<td${atributSel(i)}>${isiSel(s)}</td>`)}</tr></tfoot>` : '';
  const kelasTabel = responsif ? `${kelas} tabel-responsif` : kelas;
  return html`<div class="table-wrap${responsif ? ' table-wrap-responsif' : ''}"><table class="${kelasTabel}">${caption ? html`<caption>${caption}</caption>` : ''}<thead><tr>${th}</tr></thead><tbody>${tr}</tbody>${tf}</table></div>`;
}

export function paginasi(halaman, totalHalaman, urlHalaman) {
  if (totalHalaman <= 1) return html``;
  const tombol = [];
  if (halaman > 1) tombol.push(html`<a class="btn btn-sm btn-secondary" href="${urlHalaman(halaman - 1)}" rel="prev">‹ Sebelumnya</a>`);
  tombol.push(html`<span class="btn btn-sm btn-ghost" aria-current="page">Halaman ${halaman} dari ${totalHalaman}</span>`);
  if (halaman < totalHalaman) tombol.push(html`<a class="btn btn-sm btn-secondary" href="${urlHalaman(halaman + 1)}" rel="next">Berikutnya ›</a>`);
  return html`<nav class="pagination" aria-label="Halaman">${tombol}</nav>`;
}

// ------------------------------------------------------------------ form

export function inputCsrf(c) {
  return html`<input type="hidden" name="${FIELD_CSRF}" value="${c.csrf}">`;
}

/** <form method="post"> dengan token CSRF. */
export function formulir(c, { aksi, isi, tombol = 'Simpan', batal, kelas = '', attrs = {}, tombolKelas = 'btn', tambahan = '' }) {
  return html`<form method="post" action="${aksi}"${kelas ? raw(` class="${esc(kelas)}"`) : ''} ${atribut(attrs)}>
${inputCsrf(c)}
${isi}
<div class="form-actions"><button type="submit" class="${tombolKelas}">${tombol}</button>${tambahan}${batal ? html`<a class="btn btn-ghost" href="${batal}">Batal</a>` : ''}</div>
</form>`;
}

function opsiSelect(pilihan, nilai, kosongTeks) {
  const v = nilai === null || nilai === undefined ? '' : String(nilai);
  const satu = (o) => html`<option value="${o.nilai}"${String(o.nilai) === v ? raw(' selected') : ''}>${o.label}</option>`;
  const out = [];
  if (kosongTeks !== undefined && kosongTeks !== null) out.push(html`<option value=""${v === '' ? raw(' selected') : ''}>${kosongTeks}</option>`);
  for (const o of pilihan || []) {
    if (o.grup) {
      const sel = o.terpilih !== undefined ? o.terpilih : true;
      out.push(html`<optgroup label="${o.grup}"${o.data ? raw(` data-grup="${esc(o.data)}"`) : ''}>${o.opsi.map((x) => html`<option value="${x.nilai}"${sel && String(x.nilai) === v ? raw(' selected') : ''}>${x.label}</option>`)}</optgroup>`);
    } else {
      out.push(satu(o));
    }
  }
  return gabung(out);
}

/**
 * Satu field form.
 * f: { nama, label, tipe: text|email|password|date|tel|angka|select|textarea|centang|luas,
 *      nilai, galat, hint, wajib, lebar (span-all), satuan (teks unit), pilihan, kosong, attrs,
 *      daftarSaran (datalist), satuanLuas: [{kode,nama,m2}], nilaiSatuan }
 */
export function bidang(f) {
  const id = 'f-' + f.nama;
  const idHint = f.hint ? `${id}-hint` : null;
  const idGalat = f.galat ? `${id}-galat` : null;
  const desc = [idHint, idGalat].filter(Boolean).join(' ') || null;
  const dasar = { id, name: f.nama, 'aria-invalid': f.galat ? 'true' : null, 'aria-describedby': desc, required: Boolean(f.wajib), ...(f.attrs || {}) };
  let kontrol;
  const idList = f.daftarSaran && f.daftarSaran.length ? `${id}-saran` : null;
  // Saran boleh berupa teks atau { nilai, kategori } (kategori dipakai aplikasi.js, mis. jenis OPT otomatis).
  const daftar = idList ? html`<datalist id="${idList}">${f.daftarSaran.map((s) => (s && typeof s === 'object'
    ? html`<option value="${s.nilai}"${s.kategori ? raw(` data-kategori="${esc(s.kategori)}"`) : ''}></option>`
    : html`<option value="${s}"></option>`))}</datalist>` : '';
  switch (f.tipe) {
    case 'select':
      kontrol = html`<select ${atribut(dasar)}>${opsiSelect(f.pilihan, f.nilai, f.kosong)}</select>`;
      break;
    case 'textarea':
      kontrol = html`<textarea ${atribut({ rows: 3, maxlength: f.maks || null, ...dasar })}>${f.nilai ?? ''}</textarea>`;
      break;
    case 'centang':
      return html`<div class="field${f.lebar !== false ? ' span-all' : ''}"><label class="check"><input type="checkbox" ${atribut({ id, name: f.nama, value: '1', checked: Boolean(f.nilai) && f.nilai !== '0', 'aria-describedby': desc, required: Boolean(f.wajib), ...(f.attrs || {}) })}><span>${f.label}</span></label>${f.hint ? html`<span class="hint" id="${idHint}">${f.hint}</span>` : ''}${f.galat ? html`<span class="error" id="${idGalat}">${f.galat}</span>` : ''}</div>`;
    case 'angka':
      kontrol = html`<input ${atribut({ type: 'text', inputmode: 'decimal', autocomplete: 'off', value: f.nilai ?? '', maxlength: 24, list: idList, ...dasar })}>`;
      break;
    case 'luas': {
      const sat = f.satuanLuas || [{ kode: 'm2', nama: 'm²', m2: 1, baku: true }, { kode: 'are', nama: 'are', m2: 100, baku: true }, { kode: 'ha', nama: 'ha', m2: 10000, baku: true }];
      const pilih = f.nilaiSatuan || 'm2';
      kontrol = html`<div class="input-unit"><input ${atribut({ type: 'text', inputmode: 'decimal', autocomplete: 'off', value: f.nilai ?? '', maxlength: 24, ...dasar })}><select name="${f.nama}_satuan" aria-label="Satuan ${String(f.label).toLowerCase()}">${sat.map((s) => html`<option value="${s.kode}" data-m2="${s.m2}"${s.kode === pilih ? raw(' selected') : ''}>${s.nama}${s.baku === false ? ` (${String(s.m2).replace('.', ',')} m²)` : ''}</option>`)}</select></div>`;
      break;
    }
    default:
      kontrol = html`<input ${atribut({ type: f.tipe || 'text', value: f.nilai ?? '', maxlength: f.maks || null, list: idList, ...dasar })}>`;
  }
  if (f.satuan && f.tipe !== 'luas') kontrol = html`<div class="input-unit">${kontrol}<span class="unit">${f.satuan}</span></div>`;
  return html`<div class="field${f.lebar ? ' span-all' : ''}">
<label for="${id}">${f.label}${f.wajib ? raw(' <span class="wajib" aria-hidden="true">*</span>') : ''}</label>
${kontrol}${daftar}
${f.hint ? html`<span class="hint" id="${idHint}">${f.hint}</span>` : ''}
${f.galat ? html`<span class="error" id="${idGalat}">${f.galat}</span>` : ''}
</div>`;
}

/** Ringkasan galat di atas form (bila ada). */
export function ringkasGalat(galat) {
  const n = Object.keys(galat || {}).length;
  if (!n) return html``;
  return html`<div class="flash flash-error" role="alert"><strong>Periksa kembali isian Anda.</strong> ${n === 1 ? 'Ada 1 isian' : `Ada ${n} isian`} yang perlu diperbaiki (ditandai di bawah).</div>`;
}

export const keteranganWajib = () => html`<p class="small muted">Isian bertanda <span class="wajib">*</span> wajib diisi. Angka boleh memakai format Indonesia, mis. <code>1.250,5</code>.</p>`;
