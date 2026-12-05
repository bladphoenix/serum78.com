// Titik masuk agar `node --test build/test/` berjalan di Node baru (folder dimuat sebagai modul → index.js).
// Memuat SEMUA build/test/*.test.mjs, jadi uji tim lain (mis. peta.test.mjs) ikut berjalan tanpa mengubah berkas ini.
// Alternatif: node --test "build/test/*.test.mjs"
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
for (const nama of fs.readdirSync(dir).filter((n) => n.endsWith('.test.mjs')).sort()) {
  await import(pathToFileURL(path.join(dir, nama)).href);
}
