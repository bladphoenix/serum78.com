// CSV RFC 4180, UTF-8 dengan BOM. Mode Excel Indonesia: pemisah ";" dan koma desimal.
// Pencegahan injeksi rumus (CSV/formula injection) pada sel teks:
//  1. Sel yang diawali = + - @ tab/CR/LF diberi awalan ' agar tidak dieksekusi sebagai rumus — juga bila
//     pemicunya didahului spasi/whitespace (sebagian aplikasi memangkas spasi awal sebelum membaca rumus,
//     mis. impor LibreOffice dengan "Trim spaces" + "Evaluate formulas"), serta bentuk lebar penuh
//     ＝ ＋ － ＠ yang dapat dinormalkan menjadi pemicu biasa (pertahanan berlapis).
//  2. Pemicu rumus yang muncul SETELAH pemisah lain atau baris baru di dalam sel juga diberi '.
//     Alasannya: berkas "CSV" (pemisah ",") yang dibuka di Excel berbahasa Indonesia dipecah pada ";"
//     (pemisah daftar sistem), dan kutip di tengah sel tidak lagi dianggap pembungkus — sehingga
//     isi "x;=HYPERLINK(...)" atau "a\n=cmd|..." menjadi sel baru yang diawali "=". Hal yang sama
//     berlaku untuk berkas mode Excel (";") yang dibuka di Excel berpemisah ",". Ekspor admin memuat
//     data semua pengguna, jadi ini mencegah serangan lintas akun terhadap admin.

const BOM = '﻿';
const PEMICU_AWAL = /^(?:\s*[=+\-@＝＋－＠]|[\t\r\n])/;
const PEMICU_SETELAH_PEMISAH = /([,;\t\r\n]\s*)(?=[=+\-@＝＋－＠])/g;

/** Netralkan teks sel dari pemicu rumus spreadsheet (lihat keterangan di atas). */
export function netralkanRumus(teks) {
  let s = String(teks).replace(PEMICU_SETELAH_PEMISAH, "$1'");
  if (PEMICU_AWAL.test(s)) s = "'" + s;
  return s;
}

function sel(v, { pemisah, komaDesimal }) {
  if (v === null || v === undefined) return '';
  let s;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return '';
    s = String(v);
    if (komaDesimal) s = s.replace('.', ',');
  } else if (typeof v === 'bigint') {
    s = v.toString();
  } else {
    s = netralkanRumus(v);
  }
  if (s.includes('"') || s.includes('\n') || s.includes('\r') || s.includes(pemisah)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

/**
 * kolom: [{ id, label }] ; baris: array objek.
 * opsi.excel = true → ";" + koma desimal.
 */
export function keCsv(kolom, baris, { excel = false } = {}) {
  const o = { pemisah: excel ? ';' : ',', komaDesimal: excel };
  const garis = [kolom.map((k) => sel(k.label || k.id, o)).join(o.pemisah)];
  for (const b of baris) garis.push(kolom.map((k) => sel(b[k.id], o)).join(o.pemisah));
  return BOM + garis.join('\r\n') + '\r\n';
}

/** Kolom dari nama-nama kolom (label = nama kolom). */
export const kolomDari = (nama) => nama.map((id) => ({ id, label: id }));
