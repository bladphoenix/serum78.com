#!/usr/bin/env node
// Server pratinjau lokal yang meniru nginx produksi.
//   node build/serve.mjs [--dir=public] [--port=8078] [--app=http://127.0.0.1:3078]
// --app meneruskan /aplikasi/* dan /api/* ke server aplikasi Node.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib/util.mjs';

const arg = (k, d) => {
  const a = process.argv.find((x) => x.startsWith(`--${k}=`));
  return a ? a.slice(k.length + 3) : d;
};
const DIR = path.resolve(arg('dir', path.join(ROOT, 'public')));
const PORT = Number(arg('port', 8078));
const APP = arg('app', '');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8', '.webmanifest': 'application/manifest+json'
};

function send(res, code, file) {
  const ext = path.extname(file).toLowerCase();
  res.writeHead(code, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}

function proxy(req, res) {
  const u = new URL(req.url, APP);
  const p = http.request(u, { method: req.method, headers: { ...req.headers, host: u.host, 'x-real-ip': '127.0.0.1', 'x-forwarded-proto': 'http' } }, (r) => {
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  p.on('error', (e) => { res.writeHead(502, { 'Content-Type': 'text/plain' }); res.end('Server aplikasi tidak berjalan: ' + e.message); });
  req.pipe(p);
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let p = decodeURIComponent(url.pathname);
  if (APP && (p === '/aplikasi' || p.startsWith('/aplikasi/') || p.startsWith('/api/'))) return proxy(req, res);
  if (p.includes('..')) { res.writeHead(400); return res.end(); }
  let file = path.join(DIR, p);
  if (p.endsWith('/')) file = path.join(file, 'index.html');
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    res.writeHead(301, { Location: p + '/' + url.search });
    return res.end();
  }
  if (fs.existsSync(file)) return send(res, 200, file);
  const nf = path.join(DIR, '404.html');
  if (fs.existsSync(nf)) return send(res, 404, nf);
  res.writeHead(404);
  res.end('404');
}).listen(PORT, '127.0.0.1', () => console.log(`Pratinjau: http://127.0.0.1:${PORT}/  (folder ${DIR})${APP ? `  → aplikasi ${APP}` : ''}`));
