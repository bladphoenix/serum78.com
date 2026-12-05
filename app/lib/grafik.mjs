// Grafik batang horizontal SVG (tanpa JavaScript, tanpa gaya sebaris — patuh CSP style-src 'self').
// Label di atas batang agar tetap terbaca di layar 375 px.
import { html, raw, esc, angka } from './html.mjs';

/**
 * items: [{ label, nilai, keterangan? }]
 * opsi: { judul, satuan, desimal }
 */
export function grafikBatang(items, { judul = '', satuan = '', desimal = 2 } = {}) {
  const data = items.filter((i) => Number.isFinite(i.nilai));
  if (!data.length) return html``;
  const W = 400;
  const tinggiBaris = 40;
  const tinggiBatang = 14;
  const ruangNilai = 64;
  const maks = Math.max(...data.map((i) => i.nilai), 0) || 1;
  const panjangMaks = W - ruangNilai;
  const H = data.length * tinggiBaris + 6;
  const baris = data.map((it, i) => {
    const y = i * tinggiBaris + 4;
    const w = Math.max(2, (Math.max(0, it.nilai) / maks) * panjangMaks);
    const lbl = String(it.label).length > 52 ? String(it.label).slice(0, 51) + '…' : String(it.label);
    const nilaiTeks = angka(it.nilai, desimal, desimal);
    return `<g><text class="g-label" x="0" y="${y + 12}" fill="#5a655d" font-size="12.5">${esc(lbl)}</text>`
      + `<rect class="g-bar" x="0" y="${y + 18}" width="${w.toFixed(1)}" height="${tinggiBatang}" rx="3" fill="#2f6b3f"><title>${esc(it.label)}: ${esc(nilaiTeks)} ${esc(satuan)}${it.keterangan ? ' — ' + esc(it.keterangan) : ''}</title></rect>`
      + `<text class="g-val" x="${(w + 6).toFixed(1)}" y="${y + 30}" fill="#1c241f" font-size="12.5" font-weight="650">${esc(nilaiTeks)}</text></g>`;
  }).join('');
  const ringkas = data.map((i) => `${i.label}: ${angka(i.nilai, desimal, desimal)}`).join('; ');
  return html`<figure class="grafik-app" role="img" aria-label="${judul}${satuan ? ` (${satuan})` : ''}. ${ringkas}">
<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg" focusable="false" aria-hidden="true">${raw(baris)}</svg>
${judul ? html`<figcaption>${judul}${satuan ? ` (${satuan})` : ''}</figcaption>` : ''}
</figure>`;
}
