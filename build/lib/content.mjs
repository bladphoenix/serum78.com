// Pembaca & pemroses berkas konten (src/content/<bagian>/<slug>.html).
import fs from 'node:fs';
import path from 'node:path';
import { slugify, stripTags, rel, esc } from './util.mjs';
import { renderPanel } from './panels.mjs';

const META_RE = /^﻿?\s*<!--meta\s*([\s\S]*?)-->/;
const FORBIDDEN_TAGS = /<\s*(script|style|iframe|object|embed|form|input|button|select|textarea|link|meta|base|frame|frameset|applet|foreignObject|h1)\b/i;
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseContentFile(file, section, report) {
  const raw = fs.readFileSync(file, 'utf8');
  const m = META_RE.exec(raw);
  const where = rel(file);
  if (!m) {
    report.errors.push(`${where}: tidak ada blok <!--meta {...} --> di awal berkas`);
    return null;
  }
  let meta;
  try {
    meta = JSON.parse(m[1]);
  } catch (e) {
    report.errors.push(`${where}: JSON meta tidak valid — ${e.message}`);
    return null;
  }
  const body = raw.slice(m[0].length).trim();
  const base = path.basename(file, '.html');
  const isIndex = base === '_index';
  const slug = isIndex ? '' : base;
  let url;
  if (meta.url) url = meta.url;
  else if (isIndex) url = `/${section.slug}/`;
  else if (section.slug === 'halaman') url = `/${slug}/`;
  else url = `/${section.slug}/${slug}/`;
  return { file, where, meta, body, slug, isIndex, section, url };
}

export function validatePage(page, report) {
  const { meta, where, section, isIndex } = page;
  const err = (m) => report.errors.push(`${where}: ${m}`);
  const warn = (m) => report.warnings.push(`${where}: ${m}`);
  if (!meta.title || typeof meta.title !== 'string') err('meta.title wajib');
  else if (meta.title.length > 90) warn(`meta.title terlalu panjang (${meta.title.length} > 90)`);
  if (!meta.summary || typeof meta.summary !== 'string') err('meta.summary wajib');
  else if (meta.summary.length < 50 || meta.summary.length > 260) warn(`meta.summary sebaiknya 50–260 karakter (sekarang ${meta.summary.length})`);
  if (!isIndex) {
    if (!meta.group) err('meta.group wajib');
    else if (section.groups && !section.groups.includes(meta.group)) err(`meta.group "${meta.group}" tidak ada di _sections.json (${section.groups.join(' | ')})`);
    if (section.slug !== 'halaman' && section.slug !== 'kalkulator') {
      if (!Array.isArray(meta.sources) || !meta.sources.length) err('meta.sources wajib berisi minimal satu rujukan');
    }
  }
  if (meta.updated && !DATE_RE.test(meta.updated)) err('meta.updated harus format YYYY-MM-DD');
  if (meta.order !== undefined && typeof meta.order !== 'number') err('meta.order harus angka');
  if (meta.tags !== undefined && !Array.isArray(meta.tags)) err('meta.tags harus array');
  (meta.sources || []).forEach((s, i) => {
    if (!s || !s.title) err(`meta.sources[${i}] butuh "title"`);
    if (s && s.url && !/^https?:\/\//.test(s.url)) err(`meta.sources[${i}].url harus diawali http(s)://`);
  });
  (meta.related || []).forEach((r) => { if (typeof r !== 'string' || !r.startsWith('/')) err(`meta.related berisi "${r}" — harus URL internal yang diawali "/"`); });

  const b = page.body;
  const fm = FORBIDDEN_TAGS.exec(b);
  if (fm) err(`tag <${fm[1]}> tidak diizinkan di konten (lihat docs/PANDUAN-KONTEN.md)`);
  const tags = b.match(/<[a-zA-Z][^>]*>/g) || [];
  for (const t of tags) {
    if (/\son[a-z]+\s*=/i.test(t)) { err(`atribut event (on...=) tidak diizinkan: ${t.slice(0, 80)}`); break; }
  }
  for (const t of tags) {
    if (/\sstyle\s*=/i.test(t)) { err(`atribut style="" tidak diizinkan (CSP) — pakai kelas CSS: ${t.slice(0, 80)}`); break; }
  }
  if (/(href|src|xlink:href)\s*=\s*["']\s*javascript:/i.test(b)) err('URL javascript: tidak diizinkan');
  const imgs = b.match(/<img\b[^>]*>/gi) || [];
  for (const im of imgs) {
    const src = /src\s*=\s*"([^"]*)"/i.exec(im);
    if (!src || !(src[1].startsWith('/') || src[1].startsWith('data:image/'))) err(`<img> harus memakai berkas lokal (/assets/...) — ${im.slice(0, 80)}`);
    if (!/\salt\s*=/.test(im)) err(`<img> wajib punya atribut alt — ${im.slice(0, 80)}`);
  }
  const uses = b.match(/<use\b[^>]*>/gi) || [];
  for (const u of uses) if (/href\s*=\s*"https?:/i.test(u)) err('<use> tidak boleh merujuk URL luar');
  checkBalance(b, (m) => warn(m));
}

function checkBalance(html, warn) {
  const stack = [];
  const re = /<(\/?)([a-zA-Z][\w:-]*)\b[^>]*?(\/?)>/g;
  const noBody = html.replace(/<!--[\s\S]*?-->/g, '');
  let m;
  while ((m = re.exec(noBody))) {
    const close = m[1] === '/';
    const name = m[2].toLowerCase();
    const selfClose = m[3] === '/';
    if (VOID.has(name) || selfClose) continue;
    if (!close) { stack.push(name); continue; }
    const idx = stack.lastIndexOf(name);
    if (idx === -1) { warn(`tag penutup </${name}> tanpa pembuka (sekitar karakter ${m.index})`); return; }
    if (idx !== stack.length - 1) {
      const unclosed = stack.slice(idx + 1);
      if (unclosed.some((t) => !['p', 'li', 'dt', 'dd', 'tr', 'td', 'th', 'option', 'thead', 'tbody'].includes(t))) {
        warn(`tag <${unclosed.join('>, <')}> belum ditutup sebelum </${name}> (sekitar karakter ${m.index})`);
        return;
      }
    }
    stack.length = idx;
  }
  const left = stack.filter((t) => !['p', 'li', 'dt', 'dd', 'tr', 'td', 'th', 'option', 'thead', 'tbody'].includes(t));
  if (left.length) warn(`tag belum ditutup di akhir berkas: <${left.join('>, <')}>`);
}

function parseAttrs(s) {
  const out = {};
  const re = /([\w-]+)\s*=\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(s))) out[m[1]] = m[2];
  return out;
}

/**
 * Proses badan konten → HTML akhir + daftar isi.
 * Urutan: bungkus tabel → panel → id heading/TOC → tautan.
 */
export function processBody(ctx, page, report) {
  let html = page.body;
  const where = page.where;

  // 1. Tabel konten dibungkus agar bisa digulir di ponsel.
  html = html.replace(/<table\b/gi, '<div class="table-wrap"><table').replace(/<\/table>/gi, '</table></div>');

  // 2. Panel data.
  const panelsUsed = [];
  html = html.replace(/<div\s+([^>]*\bdata-panel="[^"]+"[^>]*)>\s*<\/div>/gi, (all, attrStr) => {
    const a = parseAttrs(attrStr);
    const name = a['data-panel'];
    const attrs = {};
    for (const [k, v] of Object.entries(a)) if (k.startsWith('data-') && k !== 'data-panel') attrs[k.slice(5)] = v;
    try {
      const p = renderPanel(ctx, name, attrs);
      panelsUsed.push(name);
      return p.html;
    } catch (e) {
      report.errors.push(`${where}: ${e.message}`);
      return `<div class="callout danger"><p>Panel “${esc(name)}” gagal dirender: ${esc(e.message)}</p></div>`;
    }
  });

  // 3. ID heading & daftar isi. id yang ditulis eksplisit di isi dan id tata letak (bagian sumber, konten utama)
  // dicadangkan dulu, agar id otomatis judul lain tidak bertabrakan dengannya.
  const DICADANGKAN = ['sumber', 'sumber-judul', 'konten', 'menu'];
  const eksplisit = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  for (const id of DICADANGKAN) if (eksplisit.includes(id)) report.errors.push(`${where}: id="${id}" dipakai tata letak halaman — ganti id itu`);
  const ganda = eksplisit.filter((x, i) => eksplisit.indexOf(x) !== i);
  if (ganda.length) report.errors.push(`${where}: id ganda di isi: ${[...new Set(ganda)].join(', ')}`);
  const used = new Set([...eksplisit, ...DICADANGKAN]);
  const toc = [];
  html = html.replace(/<h([23])(\s[^>]*)?>([\s\S]*?)<\/h\1>/gi, (all, lvl, attrs = '', inner) => {
    let id = (/\sid="([^"]+)"/.exec(attrs) || [])[1];
    const text = stripTags(inner);
    if (!id) {
      id = slugify(text) || 'bagian';
      let n = 2;
      const base = id;
      while (used.has(id)) id = `${base}-${n++}`;
      attrs = `${attrs} id="${id}"`;
    }
    used.add(id);
    if (lvl === '2') toc.push({ id, text });
    return `<h${lvl}${attrs}>${inner}</h${lvl}>`;
  });

  // 4. Tautan: catat tautan internal; tautan luar diberi rel.
  const links = [];
  html = html.replace(/<a\s+([^>]*?)href="([^"]*)"([^>]*)>/gi, (all, pre, href, post) => {
    if (/^https?:\/\//i.test(href)) {
      const attrs = pre + post;
      if (/\srel=/.test(' ' + attrs)) return all;
      return `<a ${pre}href="${href}"${post} rel="noopener">`;
    }
    if (href.startsWith('/')) links.push(href);
    return all;
  });

  const needsCalc = /data-widget="kalkulator"/.test(html);
  const words = stripTags(page.body).split(/\s+/).filter(Boolean).length;
  return { html, toc, links, needsCalc, words, panelsUsed };
}
