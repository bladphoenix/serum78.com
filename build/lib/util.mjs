// Utilitas bersama untuk build statis Serum78 (tanpa dependensi).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

/** Escape teks untuk konten HTML. */
export function esc(v) {
  if (v === null || v === undefined) return '';
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Hapus tag HTML (untuk ringkasan / indeks pencarian). */
export function stripTags(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Slug ramah URL: huruf kecil, tanpa diakritik, tanda hubung. */
export function slugify(s) {
  return String(s || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' dan ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

const nfCache = new Map();
/** Format angka gaya Indonesia (1.234,5). */
export function fmtNum(n, maxFrac = 2, minFrac = 0) {
  if (n === null || n === undefined || n === '' || Number.isNaN(Number(n))) return '–';
  const key = maxFrac + ':' + minFrac;
  let nf = nfCache.get(key);
  if (!nf) {
    nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: maxFrac, minimumFractionDigits: minFrac });
    nfCache.set(key, nf);
  }
  return nf.format(Number(n));
}

/** Angka "pintar": presisi menyesuaikan besaran nilai. */
export function fmtSmart(n) {
  const x = Math.abs(Number(n));
  if (!Number.isFinite(x)) return '–';
  if (x === 0) return '0';
  if (x >= 1000) return fmtNum(n, 0);
  if (x >= 100) return fmtNum(n, 0);
  if (x >= 10) return fmtNum(n, 1);
  if (x >= 1) return fmtNum(n, 2);
  if (x >= 0.1) return fmtNum(n, 2);
  return fmtNum(n, 3);
}

/** Rentang [min,max] → "5,5–7,0" ; angka tunggal → "6". */
export function fmtRange(r, opts = {}) {
  const f = opts.fmt || fmtSmart;
  if (r === null || r === undefined) return '–';
  if (!Array.isArray(r)) return f(r);
  if (r.length === 1 || r[0] === r[1]) return f(r[0]);
  return f(r[0]) + '–' + f(r[1]);
}

/** Normalisasi nilai tunggal/rentang menjadi [min,max]. */
export function asRange(v) {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) {
    if (v.length === 0) return null;
    if (v.length === 1) return [Number(v[0]), Number(v[0])];
    return [Number(v[0]), Number(v[1])];
  }
  const n = Number(v);
  return Number.isFinite(n) ? [n, n] : null;
}

export function mulRange(r, k) {
  if (!r) return null;
  return [r[0] * k, r[1] * k];
}

export function readJSON(file, errors) {
  try {
    const raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
    return JSON.parse(raw);
  } catch (e) {
    if (errors) errors.push(`${rel(file)}: JSON tidak valid — ${e.message}`);
    return null;
  }
}

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function rel(p) {
  return path.relative(ROOT, p).split(path.sep).join('/');
}

export function ensureDir(d) {
  fs.mkdirSync(d, { recursive: true });
}

export function writeFile(file, content) {
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, content);
}

export function listFiles(dir, ext) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile() && (!ext || d.name.endsWith(ext)))
    .map((d) => path.join(dir, d.name))
    .sort();
}

export function listDirs(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => path.join(dir, d.name))
    .sort();
}

/** Berkas sementara milik editor/penulisan atomik — jangan ikut disalin. */
export function isTempName(name) {
  return /\.tmp\.\d+\.|\.tmp$|~$|^\.#|\.swp$/.test(name);
}

/** Folder pengembangan di dalam aset yang tidak boleh ikut disajikan publik. */
export const SKIP_ASSET_DIRS = new Set(['test', 'tests', 'fixtures', '__fixtures__', 'node_modules']);

export function copyDir(src, dst, skipDirs = null) {
  if (!fs.existsSync(src)) return;
  ensureDir(dst);
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    if (isTempName(ent.name)) continue;
    if (skipDirs && ent.isDirectory() && skipDirs.has(ent.name)) continue;
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    try {
      if (ent.isDirectory()) copyDir(s, d, skipDirs);
      else fs.copyFileSync(s, d);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e; // berkas lenyap di tengah proses (penulisan paralel) → lewati
    }
  }
}

export function rmDir(d) {
  if (fs.existsSync(d)) fs.rmSync(d, { recursive: true, force: true });
}

export function hashContent(buf, len = 10) {
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, len);
}

/** Tanggal "2026-11-18" → "18 November 2026". */
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export function fmtDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return '';
  return `${Number(m[3])} ${BULAN[Number(m[2]) - 1]} ${m[1]}`;
}

/** CSV RFC 4180. sep=',' (standar) atau ';' (Excel Indonesia, desimal koma). */
export function toCSV(columns, rows, sep = ',') {
  const decComma = sep === ';';
  const cell = (v) => {
    if (v === null || v === undefined) return '';
    let s;
    if (typeof v === 'number') s = decComma ? String(v).replace('.', ',') : String(v);
    else if (Array.isArray(v)) s = v.map((x) => (typeof x === 'number' && decComma ? String(x).replace('.', ',') : String(x))).join(decComma ? ' – ' : ' - ');
    else if (typeof v === 'object') s = JSON.stringify(v);
    else s = String(v);
    if (/["\n\r]/.test(s) || s.includes(sep)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  };
  const lines = [columns.map((c) => cell(c.label || c.id)).join(sep)];
  for (const r of rows) lines.push(columns.map((c) => cell(r[c.id])).join(sep));
  return '﻿' + lines.join('\r\n') + '\r\n';
}

/** Tulis HTML minimal-indentasi (tanpa minifikasi agresif agar aman). */
export function tidy(html) {
  return html.replace(/\n{3,}/g, '\n\n');
}
