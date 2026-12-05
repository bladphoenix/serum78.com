// app.js — interaksi umum situs Serum78 (modul ES, tanpa dependensi).
import { populasiPerM2, rentang, dosisKeKgHa, fmt, fmtRentang, fmtRentangJumlah } from './agro.js?v=bd4a9823a3';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- menu
function initMenu() {
  const panel = $('#menu');
  if (!panel) return;
  const toggles = $$('[data-menu-toggle]');
  const setOpen = (open) => {
    panel.hidden = !open;
    toggles.forEach((t) => t.setAttribute('aria-expanded', String(open)));
  };
  toggles.forEach((t) => t.addEventListener('click', (e) => {
    e.preventDefault();
    setOpen(panel.hidden);
  }));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) setOpen(false); });
  document.addEventListener('click', (e) => {
    if (panel.hidden) return;
    if (panel.contains(e.target) || toggles.some((t) => t.contains(e.target))) return;
    setOpen(false);
  });
}

// ---------------------------------------------------------------- daftar isi
function initToc() {
  const toc = $('.toc');
  if (!toc) return;
  if (window.matchMedia('(max-width: 1059px)').matches) toc.open = false;
  const links = $$('a[href^="#"]', toc);
  const targets = links.map((a) => document.getElementById(decodeURIComponent(a.getAttribute('href').slice(1)))).filter(Boolean);
  if (!('IntersectionObserver' in window) || !targets.length) return;
  const obs = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      links.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + en.target.id));
    }
  }, { rootMargin: '-80px 0px -70% 0px' });
  targets.forEach((t) => obs.observe(t));
  links.forEach((a) => a.addEventListener('click', () => { if (window.matchMedia('(max-width: 1059px)').matches) toc.open = false; }));
}

// ---------------------------------------------------------------- cache data JSON
const cache = new Map();
export function getJSON(url) {
  if (!cache.has(url)) cache.set(url, fetch(url, { credentials: 'same-origin' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }));
  return cache.get(url);
}

// ---------------------------------------------------------------- hitung cepat per m²
async function initQuickM2() {
  const box = $('#quick-m2');
  if (!box) return;
  const sel = $('#quick-k', box);
  const out = $('.quick-out', box);
  let list;
  try { list = await getJSON('/data/komoditas.json'); } catch { return; }
  const bySlug = Object.fromEntries(list.map((k) => [k.slug, k]));
  let pupukMap = {};
  try { pupukMap = Object.fromEntries((await getJSON('/data/pupuk.json')).map((p) => [p.slug, p])); } catch { /* opsional */ }
  const render = () => {
    const k = bySlug[sel.value];
    if (!k) return;
    const pola = k.pola_tanam.find((p) => p.default) || k.pola_tanam[0];
    const pm = populasiPerM2(pola);
    const isi = rentang(pola.isi_per_lubang);
    const kb = rentang(k.benih && k.benih.kebutuhan_kg_ha);
    const h = rentang(k.hasil && k.hasil.potensi);
    const hasilM2 = h && (k.hasil.satuan || 't/ha') === 't/ha' ? fmtRentang([h[0] / 10, h[1] / 10]) : '–';
    const pupuk = ((k.pupuk && k.pupuk.anorganik) || []).slice(0, 4).map((e) => {
      const kgHa = dosisKeKgHa(e, pm * 10000);
      if (!kgHa) return '';
      const nama = (pupukMap[e.pupuk] && pupukMap[e.pupuk].nama) || e.nama || e.pupuk;
      return `<li>${escHtml(nama)}: <strong>${fmtRentang([kgHa[0] / 10, kgHa[1] / 10])} g</strong></li>`;
    }).join('');
    out.innerHTML = `<div class="stat-grid">
<div class="stat"><span class="stat-value">${fmt(pm)}</span><span class="stat-unit">${escHtml(pola.satuan_tanam || 'tanaman')}</span><span class="stat-label">${escHtml(pola.nama)}</span></div>
<div class="stat"><span class="stat-value">${isi ? fmtRentangJumlah([pm * isi[0], pm * isi[1]]) : '–'}</span><span class="stat-unit">${escHtml((k.benih && k.benih.bahan_tanam) || 'bibit')}</span><span class="stat-label">${isi ? fmtRentang(isi) + ' per titik' : ''}</span></div>
<div class="stat gold"><span class="stat-value">${kb ? fmtRentang([kb[0] / 10, kb[1] / 10]) : '–'}</span><span class="stat-unit">gram ${escHtml((k.benih && k.benih.satuan_benih) || 'benih')}</span><span class="stat-label">per m²</span></div>
<div class="stat soil"><span class="stat-value">${hasilM2}</span><span class="stat-unit">kg hasil</span><span class="stat-label">potensi per m²</span></div>
</div>${pupuk ? `<p class="small"><strong>Pupuk per m²:</strong></p><ul class="small">${pupuk}</ul>` : '<p class="small muted">Data pupuk belum tersedia untuk komoditas ini.</p>'}`;
    const link = $('#quick-link');
    if (link) link.href = `/kalkulator/kebutuhan-tanam/?k=${encodeURIComponent(k.slug)}`;
    const page = $('#quick-page');
    if (page && k.halaman) page.href = k.halaman;
  };
  sel.addEventListener('change', render);
  render();
}

// ---------------------------------------------------------------- pencarian
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s-]/g, ' ');

function scoreEntry(e, terms) {
  const t = norm(e.t);
  const s = norm(e.s);
  const k = norm(e.k);
  const h = norm(e.h);
  let score = 0;
  for (const term of terms) {
    let hit = false;
    if (t === term) { score += 40; hit = true; }
    if (t.startsWith(term)) { score += 15; hit = true; }
    if (t.includes(term)) { score += 10; hit = true; }
    if (k.includes(term)) { score += 6; hit = true; }
    if (h.includes(term)) { score += 4; hit = true; }
    if (s.includes(term)) { score += 3; hit = true; }
    if (!hit) return 0;
  }
  if (e.c === 'Glosarium') score -= 2;
  return score;
}

async function initSearch() {
  const list = $('#search-results');
  if (!list) return;
  const input = $('#q');
  const status = $('#search-status');
  const params = new URLSearchParams(location.search);
  input.value = params.get('q') || '';
  let index = [];
  try { index = await getJSON('/search-index.json'); } catch { status.textContent = 'Indeks pencarian gagal dimuat.'; return; }
  const run = () => {
    const q = input.value.trim();
    const terms = norm(q).split(/\s+/).filter((x) => x.length > 1);
    if (!terms.length) { list.innerHTML = ''; status.textContent = 'Ketik minimal 2 huruf.'; return; }
    const res = index.map((e) => ({ e, s: scoreEntry(e, terms) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 60);
    status.textContent = res.length ? `${res.length} hasil untuk “${q}”` : `Tidak ada hasil untuk “${q}”. Coba kata lain atau lihat peta situs.`;
    list.innerHTML = res.map(({ e }) => `<li><span class="sr-sec">${escHtml(e.c)}</span><br><a href="${escHtml(e.u)}">${escHtml(e.t)}</a><p>${escHtml(e.s)}</p></li>`).join('');
  };
  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const u = new URL(location.href);
      u.searchParams.set('q', input.value.trim());
      history.replaceState(null, '', u);
      run();
    }, 150);
  });
  $('#search-form').addEventListener('submit', (e) => { e.preventDefault(); run(); });
  run();
  input.focus();
}

// ---------------------------------------------------------------- agregat data pengguna (halaman /data/)
async function initAgregat() {
  const box = $('#agregat-pengguna');
  if (!box) return;
  try {
    const r = await fetch(box.dataset.src, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    const rows = d.produktivitas || [];
    if (!rows.length) { box.innerHTML = '<p class="muted small">Belum cukup data yang dibagikan pengguna.</p>'; return; }
    box.innerHTML = `<div class="table-wrap"><table><thead><tr><th scope="col">Komoditas</th><th scope="col">Provinsi</th><th scope="col" class="num">Catatan</th><th scope="col" class="num">Rata-rata (t/ha)</th><th scope="col" class="num">Median (t/ha)</th></tr></thead><tbody>${rows.map((x) => `<tr><td>${escHtml(x.komoditas)}</td><td>${escHtml(x.provinsi || 'Semua')}</td><td class="num">${fmt(x.n, 0)}</td><td class="num">${fmt(x.rata_t_ha, 2)}</td><td class="num">${fmt(x.median_t_ha, 2)}</td></tr>`).join('')}</tbody></table></div><p class="small muted">Diperbarui ${escHtml(d.diperbarui || '')}. Jumlah catatan dibagikan: ${fmt(d.total || 0, 0)}.</p>`;
  } catch {
    box.innerHTML = '<p class="muted small">Ringkasan data pengguna belum tersedia.</p>';
  }
}

initMenu();
initToc();
initQuickM2();
initSearch();
initAgregat();
