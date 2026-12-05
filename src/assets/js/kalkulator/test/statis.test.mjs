// Uji statis modul status-kesuburan, intensitas-serangan, dan kesuburan.js: aturan CSP (tanpa gaya/penangan sebaris,
// tanpa innerHTML/eval), kesuburan.js tanpa DOM (dipakai juga oleh aplikasi Node), dan setiap tautan internal di modul
// UI menuju halaman yang ada (build hanya memeriksa tautan di src/content, bukan di JavaScript).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '..', '..', '..', '..', '..');
const JS = path.join(ROOT, 'src', 'assets', 'js');
const MODUL_UI = ['kalkulator/status-kesuburan.js', 'kalkulator/intensitas-serangan.js'];
const baca = (f) => fs.readFileSync(path.join(JS, f), 'utf8');
const BAGIAN = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'content', '_sections.json'), 'utf8').replace(/^﻿/, '')).map((b) => b.slug);
// Halaman bangkitan modul build (docs/SPEK-PETA-POTENSI.md §5, docs/SPEK-OPT.md §2), tidak punya berkas di src/content.
const BANGKITAN = new Set(['/peta-potensi/', '/peta-potensi/kesuburan-tanah/', '/peta-potensi/metode/', '/opt/hama/', '/opt/penyakit/', '/opt/gulma/', '/opt/tanaman/']);

function halamanAda(url) {
  if (BANGKITAN.has(url)) return true;
  const bagian = url.split('/').filter(Boolean);
  if (bagian.length === 1) return BAGIAN.includes(bagian[0]) || fs.existsSync(path.join(ROOT, 'src', 'content', 'halaman', `${bagian[0]}.html`));
  if (bagian.length === 2) return fs.existsSync(path.join(ROOT, 'src', 'content', bagian[0], `${bagian[1]}.html`));
  return false;
}

test('modul UI kalkulator patuh CSP: tanpa gaya sebaris, penangan on*, innerHTML, atau eval', () => {
  const larangan = [
    [/\.style\b/, 'el.style'], [/['"]style['"]/, 'atribut style'], [/\bstyle\s*:/, 'properti style pada h()'],
    [/\b(innerHTML|outerHTML|insertAdjacentHTML)\b|document\.write/, 'penyisipan HTML'], [/\beval\s*\(|new Function\b/, 'eval'],
    [/setAttribute\(\s*['"]on/i, 'atribut on*'], [/<[a-z][^>]*\son[a-z]+\s*=/i, 'atribut on* dalam teks HTML']
  ];
  for (const f of [...MODUL_UI, 'kesuburan.js']) {
    const kode = baca(f);
    for (const [re, apa] of larangan) assert.ok(!re.test(kode), `${f}: ${apa} (${re})`);
  }
  assert.ok(!/\b(document|window|location|fetch)\b/.test(baca('kesuburan.js').replace(/\/\/.*$/gm, '')), 'kesuburan.js harus murni (tanpa DOM/jaringan)');
});

test('tautan internal di modul UI menuju halaman yang ada', () => {
  for (const f of MODUL_UI) {
    const urls = [...baca(f).matchAll(/['"`](\/[a-z0-9-]+(?:\/[a-z0-9-]+)*\/)['"`]/g)].map((m) => m[1]);
    assert.ok(urls.length >= 2, `${f}: tautan tidak terbaca`);
    for (const u of new Set(urls)) assert.ok(halamanAda(u), `${f}: tautan ${u} belum ada halamannya (tidak diperiksa build)`);
  }
});
