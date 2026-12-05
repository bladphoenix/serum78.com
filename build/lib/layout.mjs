// Templat tata letak halaman Serum78.
import { esc } from './util.mjs';

export function icon(name, cls = 'ico') {
  return `<svg class="${cls}" aria-hidden="true" focusable="false"><use href="/assets/img/ikon.svg#i-${esc(name)}"></use></svg>`;
}

const ICON_TONE = { tanah: 'soil', pupuk: 'gold', hara: 'info', kalkulator: 'gold', riset: 'info', data: 'info', hama: 'soil', peta: 'info' };
export function iconBox(name) {
  const tone = ICON_TONE[name] || '';
  return `<span class="ico-box ${tone}">${icon(name, '')}</span>`;
}

function navPanel(ctx) {
  const items = ctx.sections
    .filter((s) => !s.hidden)
    .map((s) => `<a class="nav-item" href="/${s.slug}/">${iconBox(s.icon)}<div><strong>${esc(s.title)}</strong><span>${esc(s.short)}</span></div></a>`)
    .join('');
  return `<div class="nav-panel" id="menu" hidden>
  <div class="wrap">
    <nav aria-label="Semua bagian"><div class="nav-grid">${items}
      <a class="nav-item" href="/peta-potensi/">${iconBox('peta')}<div><strong>Peta Potensi</strong><span>Klaster A/B/C padi, bawang merah, cabai</span></div></a>
      <a class="nav-item" href="/data/">${iconBox('data')}<div><strong>Data &amp; Unduhan</strong><span>Tabel riset, CSV, dan API</span></div></a>
      <a class="nav-item" href="${esc(ctx.site.appPath)}">${iconBox('aplikasi')}<div><strong>Aplikasi Pendataan</strong><span>Catat lahan, tanam, pupuk, panen</span></div></a>
    </div></nav>
    <div class="nav-extra">
      <a class="chip" href="/glosarium/">Glosarium</a>
      <a class="chip" href="/cari/">Pencarian</a>
      <a class="chip" href="/peta-situs/">Peta situs</a>
      <a class="chip" href="/tentang/">Tentang</a>
    </div>
  </div>
</div>`;
}

function header(ctx, active) {
  const cur = (k) => (active === k ? ' aria-current="page"' : '');
  return `<header class="site-header">
  <div class="wrap bar">
    <a class="brand" href="/" aria-label="${esc(ctx.site.name)} — beranda"><img src="/assets/img/favicon.svg" alt="" width="34" height="34"><span class="brand-text"><span>${esc(ctx.site.name)}</span><span class="brand-sub">${esc(ctx.site.tagline)}</span></span></a>
    <nav class="nav-primary" aria-label="Utama">
      <button type="button" data-menu-toggle aria-controls="menu" aria-expanded="false">${icon('buku')}Ensiklopedia</button>
      <a href="/peta-potensi/"${cur('peta')}>${icon('peta')}Peta Potensi</a>
      <a href="/kalkulator/"${cur('kalkulator')}>${icon('kalkulator')}Kalkulator</a>
      <a href="/data/"${cur('data')}>${icon('data')}Data Riset</a>
      <a class="btn-app" href="${esc(ctx.site.appPath)}"${cur('aplikasi')}>${icon('aplikasi')}Aplikasi</a>
    </nav>
    <div class="header-search"><a href="/cari/" aria-label="Cari">${icon('cari')}</a></div>
    <a class="menu-btn" href="/peta-situs/" data-menu-toggle aria-controls="menu" aria-expanded="false">${icon('menu')}<span>Menu</span></a>
  </div>
  ${navPanel(ctx)}
</header>`;
}

function footer(ctx) {
  const secs = ctx.sections.filter((s) => !s.hidden && s.slug !== 'kalkulator');
  const year = ctx.buildDate.slice(0, 4);
  return `<footer class="site-footer">
  <div class="wrap">
    <div class="footer-grid">
      <div class="footer-about">
        <a class="brand" href="/"><img src="/assets/img/favicon.svg" alt="" width="30" height="30"><span>${esc(ctx.site.name)}</span></a>
        <p class="muted small">${esc(ctx.site.description)}</p>
      </div>
      <div><h2>Ensiklopedia</h2><ul>${secs.map((s) => `<li><a href="/${s.slug}/">${esc(s.title)}</a></li>`).join('')}</ul></div>
      <div><h2>Alat</h2><ul>
        <li><a href="/peta-potensi/">Peta potensi lahan</a></li>
        <li><a href="/kalkulator/">Kalkulator pertanian</a></li>
        <li><a href="/data/">Data &amp; unduhan</a></li>
        <li><a href="/data/#api">API data terbuka</a></li>
        <li><a href="${esc(ctx.site.appPath)}">Aplikasi pendataan</a></li>
        <li><a href="/glosarium/">Glosarium</a></li>
      </ul></div>
      <div><h2>Informasi</h2><ul>
        <li><a href="/tentang/">Tentang Serum78</a></li>
        <li><a href="/kebijakan-privasi/">Kebijakan privasi</a></li>
        <li><a href="/syarat-penggunaan/">Syarat penggunaan</a></li>
        <li><a href="/peta-situs/">Peta situs</a></li>
      </ul></div>
    </div>
    <div class="footer-bottom">
      <span>© ${esc(year)} ${esc(ctx.site.name)}. Konten edukasi; bukan pengganti rekomendasi penyuluh setempat.</span>
      <span>Dibangun ${esc(ctx.buildDateLabel)}</span>
    </div>
  </div>
</footer>`;
}

/**
 * Dokumen HTML lengkap.
 * opts: { title, metaTitle, description, path, main, active, jsonLd[], scripts[], noindex, ogType, bodyClass }
 */
export function renderDocument(ctx, opts) {
  const site = ctx.site;
  const metaTitle = opts.metaTitle || (opts.title ? `${opts.title} — ${site.name}` : `${site.name} — ${site.tagline}`);
  const desc = opts.description || site.description;
  const canonical = site.url + (opts.path || '/');
  const ld = (opts.jsonLd || []).filter(Boolean).map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`).join('\n');
  const scripts = ['/assets/js/app.js', ...(opts.scripts || [])]
    .map((s) => `<script type="module" src="${esc(s)}?v=${ctx.assetVersion}"></script>`)
    .join('\n');
  return `<!doctype html>
<html lang="${esc(site.lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(metaTitle)}</title>
<meta name="description" content="${esc(desc)}">
${opts.noindex || ctx.forceNoindex ? '<meta name="robots" content="noindex, follow">' : '<meta name="robots" content="index, follow, max-image-preview:large">'}
<link rel="canonical" href="${esc(canonical)}">
<meta name="theme-color" content="${esc(site.themeColor)}">
<meta property="og:type" content="${esc(opts.ogType || 'website')}">
<meta property="og:site_name" content="${esc(site.name)}">
<meta property="og:locale" content="${esc(site.locale)}">
<meta property="og:title" content="${esc(opts.title || site.name)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}">
<meta name="twitter:card" content="summary">
<link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
<link rel="manifest" href="/site.webmanifest">
<link rel="stylesheet" href="/assets/css/app.css?v=${ctx.assetVersion}">
${(opts.styles || []).map((s) => `<link rel="stylesheet" href="${esc(s)}?v=${ctx.assetVersion}">`).join('\n')}
${ld}
${scripts}
</head>
<body${opts.bodyClass ? ` class="${esc(opts.bodyClass)}"` : ''}>
<a class="skip-link" href="#konten">Langsung ke konten</a>
${header(ctx, opts.active)}
<main id="konten">
${opts.main}
</main>
${footer(ctx)}
</body>
</html>
`;
}

export function breadcrumbHtml(items) {
  if (!items || !items.length) return '';
  const li = items.map((it, i) => (i < items.length - 1 && it.url ? `<li><a href="${esc(it.url)}">${esc(it.name)}</a></li>` : `<li><span aria-current="page">${esc(it.name)}</span></li>`)).join('');
  return `<nav class="breadcrumb" aria-label="Remah roti"><ol>${li}</ol></nav>`;
}

export function breadcrumbLd(ctx, items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: it.url ? ctx.site.url + it.url : undefined }))
  };
}
